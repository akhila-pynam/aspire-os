import type { Edge, Node } from "reactflow";

export type WorkflowValidationSeverity = "error" | "warning";

export type WorkflowValidationRule =
  | "trigger"
  | "terminal"
  | "incoming-connection"
  | "outgoing-connection"
  | "reachability";

export interface WorkflowValidationIssue {
  rule: WorkflowValidationRule;
  nodeId: string | null;
  message: string;
  severity: WorkflowValidationSeverity;
}

export interface WorkflowValidationCheck {
  rule: WorkflowValidationRule;
  label: string;
  passed: boolean;
}

export interface WorkflowValidationResult {
  isValid: boolean;
  checks: WorkflowValidationCheck[];
  issues: WorkflowValidationIssue[];
}

const isTrigger = (node: Node): boolean =>
  node.data?.action === "trigger" || node.type === "input";

const isTerminal = (node: Node): boolean =>
  node.data?.action === "decision_gateway" || node.type === "output";

export function validateWorkflow(
  nodes: Node[],
  edges: Edge[]
): WorkflowValidationResult {
  const issues: WorkflowValidationIssue[] = [];
  const triggers = nodes.filter(isTrigger);
  const terminals = nodes.filter(isTerminal);

  if (triggers.length === 0) {
    issues.push({
      rule: "trigger",
      nodeId: null,
      message: "Add a trigger node to start the workflow.",
      severity: "error",
    });
  }

  if (terminals.length === 0) {
    issues.push({
      rule: "terminal",
      nodeId: null,
      message: "Add a terminal node to finish the workflow.",
      severity: "error",
    });
  }

  const nodeIds = new Set(nodes.map((node) => node.id));
  const incoming = new Map<string, number>();
  const outgoing = new Map<string, string[]>();

  for (const node of nodes) {
    incoming.set(node.id, 0);
    outgoing.set(node.id, []);
  }

  for (const edge of edges) {
    if (!nodeIds.has(edge.source) || !nodeIds.has(edge.target)) continue;
    incoming.set(edge.target, (incoming.get(edge.target) ?? 0) + 1);
    outgoing.get(edge.source)?.push(edge.target);
  }

  for (const node of nodes) {
    if (!isTrigger(node) && (incoming.get(node.id) ?? 0) === 0) {
      issues.push({
        rule: "incoming-connection",
        nodeId: node.id,
        message: `Node "${node.data?.name ?? node.id}" needs an incoming connection.`,
        severity: "error",
      });
    }

    if (!isTerminal(node) && (outgoing.get(node.id)?.length ?? 0) === 0) {
      issues.push({
        rule: "outgoing-connection",
        nodeId: node.id,
        message: `Node "${node.data?.name ?? node.id}" needs an outgoing connection.`,
        severity: "error",
      });
    }
  }

  // Breadth-first traversal from every trigger handles workflows with multiple
  // valid entry points while detecting nodes isolated from all of them.
  const reachable = new Set<string>();
  const queue = triggers.map((node) => node.id);
  for (const trigger of triggers) reachable.add(trigger.id);

  for (let head = 0; head < queue.length; head += 1) {
    const currentId = queue[head];
    for (const nextId of outgoing.get(currentId) ?? []) {
      if (reachable.has(nextId)) continue;
      reachable.add(nextId);
      queue.push(nextId);
    }
  }

  for (const node of nodes) {
    if (!reachable.has(node.id)) {
      issues.push({
        rule: "reachability",
        nodeId: node.id,
        message: `Node "${node.data?.name ?? node.id}" is unreachable from any trigger.`,
        severity: "error",
      });
    }
  }

  const ruleLabels: Record<WorkflowValidationRule, string> = {
    trigger: "Trigger node",
    terminal: "Terminal node",
    "incoming-connection": "Required incoming connections",
    "outgoing-connection": "Required outgoing connections",
    reachability: "Trigger reachability",
  };
  const checks = (Object.keys(ruleLabels) as WorkflowValidationRule[]).map(
    (rule) => ({
      rule,
      label: ruleLabels[rule],
      passed: !issues.some((issue) => issue.rule === rule),
    })
  );

  return {
    isValid: issues.every((issue) => issue.severity !== "error"),
    checks,
    issues,
  };
}
