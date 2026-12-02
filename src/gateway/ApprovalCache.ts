import { checkWritableStore } from '../hosting/probes';
import * as fs from 'fs';
import * as path from 'path';
import * as lockfile from 'proper-lockfile';
import { randomUUID } from 'crypto';
import stringify from 'fast-json-stable-stringify';

// Default TTL: 1 hour (in milliseconds)
const DEFAULT_APPROVAL_TTL_MS = 60 * 60 * 1000;

// Approval polling and decisions share one hot file. Keep retry delays short:
// the default one-second first retry turns brief contention into multi-second
// stalls and can starve the claim that follows an approval.
const LOCK_OPTIONS: lockfile.LockOptions = {
  retries: { retries: 10, factor: 2, minTimeout: 5, maxTimeout: 200, randomize: true },
};

export type ApprovalDecisionState = 'applied' | 'missing' | 'expired' | 'already_decided';

export interface ApprovalRequest {
  id: string;
  /** Stable key derived from principal, action and canonical parameters. */
  key?: string;
  agentId: string;
  actionName: string;
  params: Record<string, any>;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CONSUMED';
  timestamp: string;
  expiresAt?: string;
}

export class ApprovalCache {
  private filePath: string;
  private cache: Map<string, ApprovalRequest> = new Map();
  private ttlMs: number;

  constructor(baseDir: string = './data', ttlMs: number = DEFAULT_APPROVAL_TTL_MS) {
    if (!fs.existsSync(baseDir)) {
      fs.mkdirSync(baseDir, { recursive: true });
    }
    this.filePath = path.join(baseDir, 'approvals.json');
    this.ttlMs = ttlMs;

    if (!fs.existsSync(this.filePath)) {
      fs.writeFileSync(this.filePath, '[]');
    }
    this.loadSync();
  }

  /** Check storage access without loading approvals or acquiring the writer lock. */
  async checkReadiness(): Promise<void> {
    await checkWritableStore(this.filePath);
  }

  private loadSync(): void {
    let raw: string;
    try {
      raw = fs.readFileSync(this.filePath, 'utf-8');
    } catch {
      this.cache = new Map();
      return;
    }

    try {
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) throw new Error('approval file is not an array');
      const items = parsed.filter(
        (item): item is ApprovalRequest =>
          !!item && typeof item.id === 'string' && typeof item.status === 'string',
      );
      // Preserve legacy records; derive the stable key from their stored contents.
      for (const item of items) {
        if (!item.key) item.key = this.deriveKey(item);
      }
      this.cache = new Map(items.map((item) => [item.id, item]));
      if (items.length === 0 && raw.trim() !== '[]') this.saveSync();
    } catch (error) {
      // Fail closed: a corrupt cache becomes an empty cache, never an allow-all.
      console.error('Failed to load approvals; resetting cache:', error);
      this.cache = new Map();
      this.saveSync();
    }
  }

  private saveSync(): void {
    fs.writeFileSync(this.filePath, JSON.stringify(Array.from(this.cache.values()), null, 2));
  }

  /** One lock per read-modify-write; releasing between load and save loses updates. */
  private async withLock<T>(mutate: () => T | Promise<T>): Promise<T> {
    let release: (() => Promise<void>) | undefined;
    try {
      release = await lockfile.lock(this.filePath, LOCK_OPTIONS);
      this.loadSync();
      const result = await mutate();
      this.saveSync();
      return result;
    } finally {
      if (release) await release();
    }
  }

  getKey(agentId: string, actionName: string, params: Record<string, any>): string {
    return Buffer.from(`${agentId}:${actionName}:${stringify(params)}`).toString('base64');
  }

  private deriveKey(item: ApprovalRequest): string {
    return this.getKey(item.agentId, item.actionName, item.params ?? {});
  }

  itemKey(item: ApprovalRequest): string {
    return item.key ?? this.deriveKey(item);
  }

  private isExpired(item: ApprovalRequest): boolean {
    return !!item.expiresAt && new Date(item.expiresAt) < new Date();
  }

  async isApproved(
    agentId: string,
    actionName: string,
    params: Record<string, any>,
  ): Promise<boolean> {
    return this.withLock(() => {
      const key = this.getKey(agentId, actionName, params);
      for (const item of this.cache.values()) {
        if (this.itemKey(item) !== key) continue;
        if (this.isExpired(item)) {
          this.cache.delete(item.id);
          continue;
        }
        if (item.status === 'APPROVED') return true;
      }
      return false;
    });
  }

  async isRejected(
    agentId: string,
    actionName: string,
    params: Record<string, any>,
  ): Promise<boolean> {
    return this.withLock(() => {
      const key = this.getKey(agentId, actionName, params);
      for (const item of this.cache.values()) {
        if (this.itemKey(item) !== key) continue;
        if (this.isExpired(item)) {
          this.cache.delete(item.id);
          continue;
        }
        if (item.status === 'REJECTED') return true;
      }
      return false;
    });
  }

  /** Pure read used by approval waiters; polling must not rewrite the file. */
  async getStatus(id: string): Promise<ApprovalRequest['status'] | undefined> {
    let release: (() => Promise<void>) | undefined;
    try {
      release = await lockfile.lock(this.filePath, LOCK_OPTIONS);
      this.loadSync();
      const item = this.cache.get(id);
      if (!item || this.isExpired(item)) return undefined;
      return item.status;
    } finally {
      if (release) await release();
    }
  }

  async requestApproval(
    agentId: string,
    actionName: string,
    params: Record<string, any>,
  ): Promise<string> {
    return this.withLock(() => {
      const key = this.getKey(agentId, actionName, params);
      // Reuse a live pending or unclaimed approved request for the same key.
      for (const item of this.cache.values()) {
        if (this.itemKey(item) !== key) continue;
        if (this.isExpired(item)) {
          this.cache.delete(item.id);
          continue;
        }
        if (item.status === 'PENDING' || item.status === 'APPROVED') {
          item.key = key;
          return item.id;
        }
      }
      const id = randomUUID();
      this.cache.set(id, {
        id,
        key,
        agentId,
        actionName,
        params,
        status: 'PENDING',
        timestamp: new Date().toISOString(),
        expiresAt: new Date(Date.now() + this.ttlMs).toISOString(),
      });
      return id;
    });
  }

  /** Only a pending request may be approved - no silent pre-approval. */
  async approve(
    agentId: string,
    actionName: string,
    params: Record<string, any>,
  ): Promise<boolean> {
    return this.withLock(() => {
      const key = this.getKey(agentId, actionName, params);
      for (const item of this.cache.values()) {
        if (this.itemKey(item) !== key) continue;
        if (this.isExpired(item)) {
          this.cache.delete(item.id);
          continue;
        }
        if (item.status !== 'PENDING') continue;
        item.status = 'APPROVED';
        item.key = key;
        item.expiresAt = new Date(Date.now() + this.ttlMs).toISOString();
        return true;
      }
      return false;
    });
  }

  private takeApprovalSyncById(id: string): boolean {
    const item = this.cache.get(id);
    if (!item || item.status !== 'APPROVED') return false;
    if (this.isExpired(item)) {
      this.cache.delete(item.id);
      return false;
    }
    item.status = 'CONSUMED';
    item.expiresAt = new Date(Date.now() + this.ttlMs).toISOString();
    return true;
  }

  async takeApprovalById(id: string): Promise<boolean> {
    return this.withLock(() => this.takeApprovalSyncById(id));
  }

  async takeApprovalByKey(
    agentId: string,
    actionName: string,
    params: Record<string, any>,
  ): Promise<boolean> {
    return this.withLock(() => {
      const key = this.getKey(agentId, actionName, params);
      for (const item of this.cache.values()) {
        if (this.itemKey(item) !== key) continue;
        if (this.isExpired(item)) {
          this.cache.delete(item.id);
          continue;
        }
        if (item.status !== 'APPROVED') continue;
        item.status = 'CONSUMED';
        item.key = key;
        item.expiresAt = new Date(Date.now() + this.ttlMs).toISOString();
        return true;
      }
      return false;
    });
  }

  /** Approvals are single-use: consume one after it has authorized an action. */
  async consumeApproval(
    agentId: string,
    actionName: string,
    params: Record<string, any>,
  ): Promise<boolean> {
    return this.withLock(() => {
      const key = this.getKey(agentId, actionName, params);
      for (const item of this.cache.values()) {
        if (this.itemKey(item) !== key) continue;
        if (this.isExpired(item)) {
          this.cache.delete(item.id);
          continue;
        }
        if (item.status !== 'APPROVED') continue;
        item.status = 'CONSUMED';
        item.key = key;
        item.expiresAt = new Date(Date.now() + this.ttlMs).toISOString();
        return true;
      }
      return false;
    });
  }

  /**
   * Atomically check and consume a grant in one lock.
   */
  async takeApproval(
    agentId: string,
    actionName: string,
    params: Record<string, any>,
  ): Promise<boolean> {
    return this.consumeApproval(agentId, actionName, params);
  }

  async getAll(): Promise<ApprovalRequest[]> {
    return this.withLock(() =>
      Array.from(this.cache.values()).filter((item) => !this.isExpired(item)),
    );
  }

  async updateStatus(id: string, status: 'APPROVED' | 'REJECTED'): Promise<boolean> {
    return this.withLock(() => {
      const item = this.cache.get(id);
      if (!item || item.status !== 'PENDING') return false;
      if (this.isExpired(item)) {
        this.cache.delete(id);
        return false;
      }
      item.status = status;
      item.expiresAt = new Date(Date.now() + this.ttlMs).toISOString();
      return true;
    });
  }

  async decideApproval(
    id: string,
    status: 'APPROVED' | 'REJECTED',
  ): Promise<ApprovalDecisionState> {
    return this.withLock(() => {
      const item = this.cache.get(id);
      if (!item) return 'missing';
      if (this.isExpired(item)) {
        this.cache.delete(id);
        return 'expired';
      }
      if (item.status !== 'PENDING') return 'already_decided';
      item.status = status;
      item.expiresAt = new Date(Date.now() + this.ttlMs).toISOString();
      return 'applied';
    });
  }

  async revoke(agentId: string, actionName: string, params: Record<string, any>): Promise<void> {
    await this.withLock(() => {
      const key = this.getKey(agentId, actionName, params);
      for (const item of Array.from(this.cache.values())) {
        if (this.itemKey(item) === key) this.cache.delete(item.id);
      }
    });
  }

  async clearExpired(): Promise<void> {
    await this.withLock(() => {
      for (const [id, item] of this.cache.entries()) {
        if (this.isExpired(item)) this.cache.delete(id);
      }
    });
  }
}
