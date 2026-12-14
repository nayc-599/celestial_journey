# Astronaut pose: how it's applied

Companion to `astronaut-pose.json`. Everything here comes from `index.html` plus a live capture of the rig (`?debug=1`, headless Chrome, three.js r128). "Act IV (Experience)" is internal act index 3, `POSES[3]`.

## Relative to rest vs set absolutely

**All 18 posed bones are relative to rest.** Every frame, `applyRigPose` sets:

```
bone.quaternion = restQ * quaternionFromEuler(offset + drift)   // Euler order XYZ
```

- `restQ` is the bone's own rotation in the GLB, captured once on load. The live capture matched the GLB's rest rotations to 1e-7, so the same GLB gives the same result anywhere.
- The offset is post-multiplied, so it rotates in the bone's local frame, on top of rest.
- The JSON's `bones[].quaternion` is already the composed result (rest × Act IV offset, no drift). Copy it straight onto `bone.quaternion`.
- `restQuaternion` and `offsetEulerXYZ` are included so you can re-compose it or add the drift.

Posed bones (slot → bone):

| Slot | Bone | Slot | Bone |
|---|---|---|---|
| hips | Hip81 | spine | Spine_16 |
| neck | neck41 | head | head42 |
| shoulderL / R | L_Clevicle9 / R_Clevicle43 | upperArmL / R | L_Arm10 / R_Arm44 |
| foreArmL / R | L_Elbow11 / R_Elbow45 | handL / R | L_Wrist12 / R_Wrist46 |
| thighL / R | L_Thigh82 / R_Thigh88 | shinL / R | L_Knee83 / R_Knee89 |
| footL / R | L_Ankle84 / R_Ankle90 | | |

- No bone positions are ever written. The other 72 bones stay at their GLB rest pose.
- There's no `chest` bone on this rig. That slot is unresolved and skipped.
- `POSES[3]` gives `shoulderL` an offset of zero, but it still receives drift.

**These are set absolutely (not relative):**

- **Root (`astro`) orientation.** Rebuilt from scratch every frame with `lookAt` (`astroOrientFor`); nothing accumulates.
  - In Act IV it looks a little further along the trail curve. At rest the figure is at the curve's end, so the look-ahead point equals its own position and `lookAt` degenerates to identity.
  - Other acts add local `rotateX/Y/Z` after the `lookAt`.
- **`astroTumble.rotation`.** Assigned absolutely each frame from three sines (the idle tumble).
- **`holder.rotation.y`.** Set once to `ASTRO_FRONT_YAW` (0).
- **Root scale.** Eased toward a per-act target (Act IV target = 1).

## Calibration offsets

| What | Value | Where it comes from |
|---|---|---|
| `ASTRO_FRONT_YAW` | 0 rad | Measured offline: the raw export's visor already faces +Z. |
| `_astroFrontSign` | +1 | Detected at load from the toe vs ankle offset. +1 means `lookAt` is used as-is, with no mirroring. |
| Normalisation scale | 1.062616 on `gltf.scene` | `astroHeight / bboxHeight`, where `astroHeight` = 2.519951 is the height of the site's built-in placeholder figure. |
| Recentre offset | (0, -1.259358, 0.067667) on `gltf.scene` | Moves the model's bounding-box centre onto the holder origin. |
| GLB's own unit scale | 0.01 on `RootNode0` | Comes from the export. The site leaves it alone. |
| Bone-slot exclusion | names containing "handle" | Stops the `L_bagPackHandle` bone being matched as the hand. |

**No per-axis multipliers.** The old `POSE_AXIS` calibration system was removed. `__calibrate()` now only logs measurements and changes nothing.

**Axis convention on this rig**, verified live with `__boneTool()`:
- **upperArm:** local Z lowers the arm (same sign both sides). Local Y swings it (sign mirrors L/R).
- **foreArm:** bends on local Y (mirrors L/R).
- **thigh:** local Z flexes the hip forward (same sign both sides). Local X abducts (mirrors).
- **shin:** bends on local Z (negative = bent, both sides).
- **spine, neck, head and hips:** X = pitch (positive is forward), Y = twist, Z = side lean.

## Motion that still runs in Act IV

The code calls Act IV "frozen", but that only means its per-act root offset is zero. Three global motions keep running, with all parameters in the JSON's `idle` section:

1. **Per-bone drift** on all 18 bones: `sin(t·f + φ) · amp`, split across X/Y/Z as 0.4 / 0.6 / 1.0.
2. **Root tumble** on `astroTumble`, up to 0.19 rad, with periods of 56 to 89 s.
3. **Root bob:** ±0.02 in y, with a 15 s period.

## Every pose in the code

| Name | Used in |
|---|---|
| `POSES[0]` "Lounge" (hand-captured live; marked do-not-modify) | Act I Origin |
| `POSES[1]` "Drift recline" | Act II About |
| `POSES[2]` "Streamline" | Act III Education |
| `POSES[3]` (marked "Frozen — do not change") | **Act IV Experience** |
| `POSES[4]` "Reach" | Act V Projects |
| `POSES[5]` "Standing" | Act VI Skills |
| Hop phases (wind-up, push-off, flight, landing, recovery) layered on `POSES[5]` | Act VI, while hopping between platforms |
| `POSES[6]` "Settled" (drift at 60%) | Act VII Contact |
| `LAUNCH_STAND` → `LAUNCH_CROUCH` → `LAUNCH_EXTEND` → `POSES[0]` | Intro launch (no drift during the launch) |
| Root orientation per act (`astroOrientFor`) | All acts |
| Root idle offset per act (`astroIdleOffset`) | All acts except IV |
| Root scale boosts: +0.35 Cluster, +0.2 Projects, +1.05 Waystation | Acts III, V, VI |
| Procedural-figure pose and "reach" arm (`applyProceduralPose`) | Only if the GLB fails to load |
| GLB clips `floating`, `idle`, `wave`, `moon_walk` | Not used. `astroAnimEnabled = false` |

**Wave.** The site has no wave or arm gesture of its own. The GLB's unused `wave` clip (1.97 s) is in the JSON. Its keyframes are absolute local rotations, not offsets, so play it directly rather than adding it on top of the pose.

## Camera (Act IV)

- **Position and target:** fixed. Position `EXP_CAM (100, 12, -13)`, looking at `EXP_LOOK (100, 9, -56)`.
- **Lens:** 52° vertical field of view, up = +Y.
- **Relative to the astronaut:** camera at (-22.0, +5.5, +42.0), target at (-22.0, +2.5, -1.0).
- **What the visitor sees:** the figure sits small at the right of the frame, about 48 units from the camera.
