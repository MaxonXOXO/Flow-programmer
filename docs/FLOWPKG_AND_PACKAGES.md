# `flowpkg` & Component Packages

Flow IDE separates reusable logic and hardware drivers into two clean, portable JSON formats:
1. **`.flowpkg.json` (`flowpkg@1`)** — Shareable custom function subflows exported and imported by users.
2. **`flow-packages/*.flow.json`** — Built-in canonical hardware component packages (sensors, actuators, displays, motor drivers, and wireless modules).

---

## 1. The `.flowpkg.json` Format (`flowpkg@1`)

Implemented in [`lib/packages/flowpkgIO.ts`](../lib/packages/flowpkgIO.ts) and instantiated via `lib/packages/packageGraphInstantiator.ts`.

Any user-defined function node in Flow IDE can be exported as a portable `.flowpkg.json` file and shared with classmates, students, or the open source community.

### Schema

```json
{
  "schemaVersion": "flowpkg@1",
  "id": "local_smooth_average_1735600000000",
  "name": "smooth_average",
  "description": "Computes a rolling average of analog sensor samples.",
  "createdAt": 1735600000000,
  "functionParams": {
    "name": "smooth_average",
    "returnType": "float",
    "inputs": [
      { "name": "pin", "type": "int" },
      { "name": "samples", "type": "int" }
    ]
  },
  "graph": {
    "nodes": [],
    "edges": []
  }
}
```

### Key APIs (`lib/packages/flowpkgIO.ts`)

| Function | Purpose |
| :--- | :--- |
| `exportFunctionAsFlowPkg({ fnNode, subflowNodes, subflowEdges })` | Serializes a function node and its internal subflow graph into a validated `flowpkg@1` JSON document with a sanitized `.flowpkg.json` filename. |
| `importFlowPkg(rawText)` | Parses and validates JSON text, checking `schemaVersion === 'flowpkg@1'`, valid `name`, typed `functionParams.inputs`, and `graph.nodes`/`graph.edges` arrays. |

---

## 2. Built-in Component Library (`flow-packages/`)

Flow IDE ships with **22 built-in hardware component packages** stored as declarative JSON in [`flow-packages/`](../flow-packages/):

| Category | Packages |
| :--- | :--- |
| **Sensors** | `dht11`, `flame_sensor`, `ir_obstacle`, `ldr_light`, `mq_gas`, `pir_motion`, `push_button`, `soil_moisture`, `ultrasonic_hcsr04`, `vibration_sensor`, `water_level` |
| **Actuators** | `buzzer`, `dc_motor`, `led`, `relay`, `servo_motor` |
| **Motor Drivers** | `l293d`, `l298n` |
| **Displays** | `lcd_16x2`, `oled_display` |
| **Wireless** | `hc05_bluetooth`, `nrf24l01` |

Each package defines its pins, required electrical capabilities, configurable parameters, target-specific dependencies (`includes`, `libraries`, `globals`, `setup`), and an inspectable internal driver subflow.

---

## 3. Whitebox Subflow Overrides

Unlike black-box libraries where beginners cannot see how a sensor works:
- **Double-click any sensor or actuator** on the canvas to open its internal driver subflow in the Subflow Inspector.
- **Unlock & Customize** the driver logic (for example, changing trigger pulse width, adding a calibration offset, or tuning filtering math).
- **Instance-Scoped Persistence:** Overrides are saved inside the `.flow` (v2) project file without mutating global package definitions.
- **Revert Anytime:** Discard overrides to restore the clean default package template.

During compilation, Stage 2 (`componentExpander.ts`) resolves the effective subflow (override if present, package template otherwise) before building the Universal AST.
