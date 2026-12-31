# Reverse Parsing (Bidirectional C++ → Graph)

One of Flow IDE's most powerful capabilities for education and real-world workflows is **reverse parsing**: taking existing Arduino/embedded C++ code and automatically reconstructing the **hardware schema**, **logic flowchart**, and **subflows**.

Students who inherit example sketches online can paste them into Flow IDE and *immediately visualize what the code actually does* — turning passive copy-pasting into active understanding.

---

## Public Entrypoint

The reverse compiler mirrors the forward compiler with a stateless API in [`lib/compiler/api/decompile.ts`](../lib/compiler/api/decompile.ts):

```ts
export function decompile(request: DecompileRequest): DecompileResult
```

### Pipeline

```mermaid
flowchart LR
    Src["C++ Source String"] --> Lex["cppFrontend.ts<br/>Lexer &amp; Recursive Descent Parser"]
    Lex --> Unit["ParsedCppUnit<br/>(#include, #define, globals, functions)"]
    Unit --> TL["targetLifter.ts<br/>Canonical Pin &amp; Expr Lifting"]
    TL --> CL["componentLifter.ts<br/>Component Pattern Recognition"]
    CL --> IR["Canonical IRProgram"]
    IR --> G["irToGraph.ts<br/>Graph Synthesizer"]
    G --> Out["Schema Graph +<br/>Flow Graph +<br/>SubFlows"]
```

---

## Stage by Stage

### 1. C++ Frontend (`lib/compiler/reverse/cppFrontend.ts`)
A self-contained lexer and parser tailored for embedded C++ / Arduino sketches (zero heavy external native compiler dependencies):
- Extracts `#include` headers and `#define` constants.
- Tokenizes keywords, types (`int`, `float`, `uint8_t`, `unsigned long`, `String`, `bool`, etc.), identifiers, literals, operators (`==`, `!=`, `<=`, `>=`, `&&`, `||`, `+=`, `++`, shifts, etc.), and punctuation.
- Parses global declarations, `setup()`, `loop()`, and user-defined functions into a structured `ParsedCppUnit`.

### 2. Target Lifter (`lib/compiler/reverse/targetLifter.ts`)
Normalizes target-specific idioms back into canonical IR constructs:
- `liftPinToCanonical()` maps numeric or alias pins back to board-canonical pin IDs.
- `liftExpression()` lifts `digitalRead`, `analogRead`, `pulseIn`, `Serial.parseInt`, unary/binary expressions, and calls.
- `liftTargetStatement()` lifts `pinMode`, `digitalWrite`, `analogWrite`, `delay`, `delayMicroseconds`, `Serial.print/println`, `if/else`, `for` loops, variable declarations, and assignments.

### 3. Component Lifter (`lib/compiler/reverse/componentLifter.ts`)
Recognizes hardware component patterns (e.g., libraries, globals, setup calls, and pin bindings) and lifts them into `IRComponentInstance` and `IRPinBinding` records inside the canonical `IRProgram`.

### 4. IR-to-Graph Synthesizer (`lib/compiler/reverse/irToGraph.ts`)
`irToGraphs(ir)` converts the canonical `IRProgram` into three ready-to-render React Flow graphs:
- **`schema`** — MCU board node, recognized component breakout nodes, and pin-to-pin wiring edges.
- **`flow`** — Main `Start` → sequential/branching nodes (`if/else` with explicit `flow_converge` merge nodes!) → `End`.
- **`subFlows`** — Synthesized subflow graphs for user-defined helper functions.

---

## Explicit Hardware Contract

Just like `compile()`, `reverseCompileToIR()` strictly requires `{ boardId, targetId }`. It never silently defaults to Arduino Uno — ensuring pins and capabilities are lifted accurately for the chosen board.

---

## Using It in Flow IDE

In the IDE, open the **Code & Build** panel (powered by Monaco Editor), edit or paste C++, and click **Sync to Canvas**. `decompile()` runs deterministically and updates the visual workspace while surfacing any reverse-parser diagnostics if unsupported C++ syntax is encountered.
