# Drag and drop

Dragging is a **client-only presentation**. The client turns each finished drag into **one operation** from the [[Editor]] and sends it, and the server applies and validates it like a click. The client never decides what is valid and never saves.

| Gesture | While dragging (client) | On drop (sent) |
|---|---|---|
| Move: drag the handle ⠿ | the card is moved in the DOM before the card under the pointer; the grid reflows live | `move` with the new index (from the reading order) |
| Resize: drag the right edge | pointer x → whole columns (grid width, gap, column count) | `resize:<id>:<columns>` |
| Add: drag from the drawer | a placeholder shows where it lands | `add:<type>:<index>` |
| Remove: drop on the "+" button | the button turns into a drop zone | `remove:<id>` |

- **Escape** cancels: the DOM goes back to its state before the drag, and nothing is sent.
- **Index = reading order.** Placement is order-only ([[Layout rule]]), so the position in the DOM is the position in the array.
- **The server answers with the redrawn grid.** A refused change (e.g. a width outside the range) is redrawn as before, with a message.
- **Not essential:** every gesture has a keyboard/touch equivalent in the "…" panel. Drag and drop is built after the panel.

```mermaid
sequenceDiagram
  participant U as User
  participant C as Client (editor.ts)
  participant S as Server
  U->>C: drag handle, move pointer
  C->>C: move card in DOM, grid reflows
  U->>C: drop
  C->>S: draft + one op (move, resize, add or remove)
  S->>S: apply, validate
  S-->>C: redrawn grid + message
```

PoC: `client/editor.ts`

---

← [[Editor]] · [[Roadmap]] · [[Decisions]] →
