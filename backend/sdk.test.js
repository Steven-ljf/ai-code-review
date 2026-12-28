const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { setImmediate: nextTurn } = require("node:timers/promises");
const { SDK } = require("./sdk");

function setup() {
  const frames = [];
  const ws = new EventEmitter();
  ws.readyState = 1; // OPEN
  ws.send = (data) => frames.push(JSON.parse(data));
  return { sdk: new SDK(ws), ws, frames };
}

function singleBatch(frames) {
  assert.equal(frames.length, 1);
  assert.equal(frames[0].type, "batch");
  return frames[0].messages;
}

test("creates children before their parent in a single frame", async () => {
  const { sdk, frames } = setup();
  const row = sdk.container();
  const label = sdk.text().text("Buy milk");
  row.children(label);
  await nextTurn();

  const messages = singleBatch(frames);
  assert.deepEqual(messages.map(({ type, id }) => [type, id]), [
    ["create", label.id],
    ["create", row.id],
  ]);
  assert.deepEqual(messages[1].children, [label.id]);
});

test("replaces a label with an editor without exposing an intermediate tree", async () => {
  const { sdk, frames } = setup();
  const label = sdk.text();
  const row = sdk.container().children(label);
  await nextTurn();
  frames.length = 0;

  const editor = sdk.input();
  label.destroy();
  row.children(editor);
  await nextTurn();

  const messages = singleBatch(frames);
  assert.equal(messages.length, 3);
  assert.equal(messages[0].type, "create");
  assert.equal(messages[0].id, editor.id);
  assert.deepEqual(messages.find((m) => m.type === "children"), {
    type: "children", id: row.id, children: [editor.id],
  });
  assert.ok(messages.some((m) => m.type === "destroy" && m.id === label.id));
});

test("stops dispatching client events after a component is destroyed", async () => {
  const { sdk, ws } = setup();
  const values = [];
  const input = sdk.input().on("change", (value) => values.push(value));
  function change(payload) {
    const message = { type: "event", id: input.id, event: "change", payload };
    ws.emit("message", JSON.stringify(message));
  }
  await nextTurn();

  change("before");
  input.destroy();
  change("after");
  assert.deepEqual(values, ["before"]);
});
