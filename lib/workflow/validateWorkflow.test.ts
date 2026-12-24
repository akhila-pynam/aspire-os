import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Edge, Node } from "reactflow";
import { validateWorkflow } from "./validateWorkflow";

const node = (
  id: string,
  action: string,
  type?: string
): Node => ({
  id,
  type,
  position: { x: 0, y: 0 },
  data: { action, name: id, label: "Display text is not workflow metadata" },
});

const edge = (source: string, target: string): Edge => ({
  id: `${source}-${target}`,
  source,
  target,
});

describe("validateWorkflow", () => {
  it("accepts the default trigger, branches, and terminal graph", () => {
    const nodes = [
      node("1", "trigger", "input"),
      node("2", "llm_inference"),
      node("3", "vector_search"),
      node("4", "decision_gateway", "output"),
    ];
    const edges = [
      edge("1", "2"),
      edge("1", "3"),
      edge("2", "4"),
      edge("3", "4"),
    ];

    assert.equal(validateWorkflow(nodes, edges).isValid, true);
    assert.deepEqual(validateWorkflow(nodes, edges).issues, []);
  });

  it("reports missing trigger and terminal nodes for an empty graph", () => {
    const result = validateWorkflow([], []);

    assert.equal(result.isValid, false);
    assert.deepEqual(
      result.issues.map(({ rule, nodeId }) => [rule, nodeId]),
      [
        ["trigger", null],
        ["terminal", null],
      ]
    );
  });

  it("reports a missing trigger when a workflow has only a terminal node", () => {
    const result = validateWorkflow(
      [node("terminal", "decision_gateway", "output")],
      []
    );

    assert.ok(result.issues.some((issue) => issue.rule === "trigger"));
  });

  it("reports a missing terminal when a workflow has only a trigger node", () => {
    const result = validateWorkflow(
      [node("trigger", "trigger", "input")],
      []
    );

    assert.ok(result.issues.some((issue) => issue.rule === "terminal"));
  });

  it("uses node metadata and types rather than display labels", () => {
    const result = validateWorkflow(
      [node("source", "trigger", "input"), node("sink", "decision_gateway", "output")],
      [edge("source", "sink")]
    );

    assert.equal(result.isValid, true);
  });

  it("reports missing required incoming and outgoing connections", () => {
    const nodes = [
      node("trigger", "trigger", "input"),
      node("middle", "llm_inference"),
      node("terminal", "decision_gateway", "output"),
    ];
    const result = validateWorkflow(nodes, []);

    assert.ok(
      result.issues.some(
        (issue) => issue.rule === "incoming-connection" && issue.nodeId === "middle"
      )
    );
    assert.ok(
      result.issues.some(
        (issue) => issue.rule === "outgoing-connection" && issue.nodeId === "trigger"
      )
    );
  });

  it("detects a disconnected component with valid local connections", () => {
    const nodes = [
      node("trigger", "trigger", "input"),
      node("terminal", "decision_gateway", "output"),
      node("isolated-a", "llm_inference"),
      node("isolated-b", "vector_search"),
    ];
    const result = validateWorkflow(nodes, [
      edge("trigger", "terminal"),
      edge("isolated-a", "isolated-b"),
      edge("isolated-b", "isolated-a"),
    ]);

    assert.deepEqual(
      result.issues
        .filter((issue) => issue.rule === "reachability")
        .map((issue) => issue.nodeId)
        .sort(),
      ["isolated-a", "isolated-b"]
    );
  });
});
