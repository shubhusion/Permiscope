interface GroupState {
  alternation: boolean;
  quantified: boolean;
  hasQuantifier: boolean;
  parent?: GroupState;
}

/**
 * Conservative validation of blocked-command patterns. `safe-regex` is a
 * heuristic and accepts ambiguous alternations inside quantified groups, which
 * can backtrack exponentially. This scanner rejects those constructs rather
 * than trying to prove them safe. Rejecting a benign pattern is preferable to
 * accepting a ReDoS vector in a fail-closed guardrail.
 */
export function isRegexSafe(pattern: string): boolean {
  // Non-capturing groups, lookarounds and inline flags are not needed by our
  // command patterns and make a lexical analysis unreliable.
  if (pattern.includes('(?')) return false;
  if (/\\\d/.test(pattern)) return false; // backreferences

  const stack: GroupState[] = [];
  const groups: GroupState[] = [];
  let inClass = false;

  const quantifierAt = (index: number): number | undefined => {
    const next = pattern[index + 1];
    if (next === '*' || next === '+' || next === '?') return index + 1;
    if (next === '{') {
      const end = pattern.indexOf('}', index + 2);
      return end === -1 ? undefined : end;
    }
    return undefined;
  };

  for (let i = 0; i < pattern.length; i += 1) {
    const char = pattern[i];
    if (char === '\\') {
      i += 1;
      continue;
    }
    if (inClass) {
      if (char === ']') inClass = false;
      continue;
    }
    if (char === '[') {
      inClass = true;
      continue;
    }
    if (char === '(') {
      const group: GroupState = {
        alternation: false,
        quantified: false,
        hasQuantifier: false,
        parent: stack[stack.length - 1],
      };
      stack.push(group);
      groups.push(group);
      continue;
    }
    if (char === ')') {
      const group = stack.pop();
      if (!group) return false;
      const quantifier = quantifierAt(i);
      if (quantifier !== undefined) {
        group.quantified = true;
        i = quantifier;
      }
      continue;
    }
    if (char === '|') {
      if (stack.length) stack[stack.length - 1].alternation = true;
      continue;
    }
    if (char === '*' || char === '+' || char === '?') {
      if (stack.length) stack[stack.length - 1].hasQuantifier = true;
      continue;
    }
    if (char === '{') {
      const end = pattern.indexOf('}', i + 2);
      if (end === -1) return false;
      if (stack.length) stack[stack.length - 1].hasQuantifier = true;
      i = end;
    }
  }

  if (inClass || stack.length) return false;

  for (const group of groups) {
    if (group.quantified && group.hasQuantifier) return false;
    if (!group.alternation) continue;
    let current: GroupState | undefined = group;
    while (current) {
      if (current.quantified) return false;
      current = current.parent;
    }
  }
  return true;
}
