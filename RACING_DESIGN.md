# Street Racing Feature Design

Status: Draft for review

Date: December 10, 2026

Scope: Keyboard controls, single player

## 1. Overview

Add street races to the existing free-roam game. While driving a car, the player presses **Ctrl+R** to start a race in their current vehicle. The game chooses a predefined course and one of its authored variations, teleports the player to its starting intersection, clears their police record and pursuit, and places two randomized opponents ahead of them.

All three racers remain stationary through **3–2–1–Go**. The player then follows ordered checkpoint arches through the live city. Existing traffic, collisions, police, transportation controls, and map behavior continue to work.

Races target approximately **2–3 minutes** of driving. They end when the player finishes, exits or changes vehicles, changes transportation mode, receives a citation, or uses an existing teleport control. Ctrl+R starts a different course, including during the countdown or an active race.

## 2. Requirements and Boundaries

### Confirmed behavior

- Any car model can enter; the player keeps the car they are currently driving.
- Each start selects a predefined course with an authored variation. Some courses may be loops driven twice.
- A restart selects a different base course, rather than merely another variation of the same course.
- Two opponents start ahead of the player in randomized cars and race aggressively while giving the player a reasonable chance to win.
- Opponents have clear indicators above their cars while racing.
- Checkpoints resemble upright semicircular arches resting on the road. They must be collected in order, from either direction.
- Show the next checkpoint prominently and a faint preview of the checkpoint after it.
- A small arrow above the bottom control hints points directly toward the next checkpoint.
- The minimap clearly highlights the race course.
- Starting or restarting clears the existing police stars and pursuit once. After Go, actual race driving violations such as speeding and red lights are reported and can start a new pursuit; an actual citation cancels the race.
- Map-click teleports and Teleport menu destination buttons both cancel the race.
- Opening the full map does not pause or cancel the race.
- Finishing reports the player's place. The player remains where they finished or cancelled.
- When their racing role ends, opponents lose their indicators and continue as ordinary NPC traffic.
- Race state, records, and rewards are not saved. No race timer is displayed.

### Implementation defaults

These details fill gaps in the interview and can be tuned during implementation:

- Show compact live position, checkpoint progress, and lap progress where applicable; omit elapsed and best times.
- Preserve the existing clean-view HUD toggle for race overlays.
- Reject race starts while split screen is active. If split screen begins during a race, cancel that race and let split screen start normally.
- Ordinary car bodies, including SUVs, pickups, and larger drivable road vehicles, are eligible without a model whitelist. Motorcycles, bicycles, rail vehicles, boats, and aircraft are outside the car-only entry condition. Do not use `activeMode === 'car'` alone: the game also represents some other vehicles in that mode.
- Cars with attached equipment retain that equipment through the existing vehicle teleport behavior. Course and grid validation must account for the vehicle's complete footprint.
- A cancellation shows a brief reason. It does not display a finishing place.

## 3. Player Flow and Controls

### Starting a race

1. Handle a fresh Ctrl+R press while the player is in an eligible car and single-player view.
2. Choose a valid base course different from the last course, then choose an authored variation and its start grid.
3. Validate the course, checkpoint placements, and space for the player's car and both opponents before moving the player.
4. End any previous racing roles and overlays. Previous opponents become ordinary traffic.
5. Use the existing teleport pathway to position the player's current car at the selected starting intersection, facing the course. Reset motion and the camera through that pathway.
6. Call the existing `trafficSystem.resetPolice()` to clear the player's record, stars, active pursuit, and pursuit helicopter.
7. Spawn exactly two race opponents ahead of the player, positioned without overlap.
8. Display the course, checkpoint arches, opponent indicators, navigation arrow, and **3–2–1–Go** countdown.
9. Release all three cars together on Go.

During the countdown, lock translation, rotation, and driving controls for all three starting cars. The lock must prevent ambient traffic contacts from pushing them off the grid. It must still allow the player's existing exit, transportation, and teleport actions to cancel the race. Clear held driving input at placement; normal driving input takes effect on Go.

### Shortcut behavior

- Ctrl+R starts a race when idle and restarts on a different base course when already racing or counting down.
- Consume the shortcut so it does not reload the browser. Plain R and Shift+R retain their existing radio behavior.
- Ignore key repeats and avoid race activation while typing into a field or while the full map owns keyboard input.
- Outside an eligible car, consume Ctrl+R and show a brief “Get in a car to race” notice.
- Add a keyboard hint near the existing driving controls: **Ctrl+R Race**, changing to **Ctrl+R New race** during an active race.
- No controller shortcut, touch button, or multiplayer racing is added.

## 4. Courses and Variations

### Authored course catalog

Store course definitions separately from race logic. Each base course contains:

| Field | Purpose |
| --- | --- |
| `id`, `name` | Stable course identity and display name |
| `variants` | Authored alternatives such as a different street branch, finishing stretch, or loop configuration |
| `startGrid` | Starting intersection, approach direction, and safe candidate positions |
| `path` | Connected, drivable road segments, including the bends between intersections |
| `checkpoints` | Ordered arch positions, road elevation, orientation, and trigger dimensions |
| `laps` | One pass for a sprint; one or two laps for a circuit |
| `finish` | Terminal checkpoint and an onward connection to ordinary traffic |

Use at least three distinct base courses for useful variety. Final street selections require in-game driving checks; possible settings include downtown, campus, and wider outer streets. Target 2–3 minutes for the total race, including both laps of a two-lap course. Different player cars will naturally produce different completion times.

### Randomization rules

Select the base course first, excluding the last successfully started base course, then select a valid variation. Keep this history only in memory. Variations are complete validated paths; do not arbitrarily shuffle checkpoint order or assemble disconnected streets.

An initial start may use any valid base course. If no different course can accommodate the current car and live closures, leave the player and existing race unchanged and show that no alternate course is available.

### Validation

- Every route segment must be drivable and connected to the next segment, with correct bridge or road-deck elevation.
- Honor authored road direction and exclude live closed segments; aggressive driving does not require authoring impossible routes.
- Validate against the lane graph used by traffic. The map's existing GPS helper can fall back to reversed one-way routing or a straight line, so its returned path alone is insufficient validation.
- Provide enough room for all three grid positions, including the player's vehicle and attached equipment.
- Place arches after turns where drivers can see and approach them. Begin tuning around 100–250 meters between checkpoints, with closer spacing where turns require guidance.
- Keep loop start and finish progression unambiguous, and validate all authored deviations individually.

## 5. Checkpoint Arches and Progress

Draw an upright glowing semicircle across the usable road width, with its ends resting near the road surface. Size it to the road and eligible vehicle envelope. Arches are visual markers and triggers, not physical obstacles.

Use a bright cyan active arch, a dimmer preview arch, and a distinct finish treatment. Place them at actual road elevation so an elevated road and the street below cannot trigger each other's checkpoints. Reuse geometry and materials; only two checkpoint arches need to be shown at a time.

Only the next required checkpoint can advance progress. A player may take shortcuts or approach from either direction, but missing a checkpoint requires returning to it. Reaching a later checkpoint has no effect.

Detect passage using the vehicle's movement between simulation steps against the arch opening, with a small forgiving margin. This avoids missing an arch at high speed. Do not count a checkpoint merely because the vehicle is nearby. Explicit teleports must be processed as teleports, never as a long movement segment through several checkpoints.

Advance each checkpoint once per visit in the ordered sequence. For looped races, expand progress into lap-aware checkpoint occurrences so crossing a shared start/finish location cannot award multiple laps. At the end of lap one in a two-lap race, show **Lap 2/2** and activate the next required arch.

## 6. Opponent Cars and Race Position

### Vehicles and driving

Create two opponents from randomized ordinary NPC car models and paint colors. Keep existing collision shapes, terrain handling, and vehicle presentation. They must be actual moving cars that the player can collide with, rather than visual objects sliding along a route.

Each rival's sole driving objective is to cross its next uncollected checkpoint. Drive toward course waypoints leading to that arch and aim through its opening. If a rival misses an arch, turn back to collect it. Override ordinary lane-driving, intersection queues, siren yielding, parking, and incidental traffic goals for these two cars. Steer around physical obstacles and keep collision response. When a racing role ends, reconnect the car to ordinary NPC traffic.

Tune their target pace relative to the player's car capabilities, route curvature, and current race gap. Allow modest, bounded pace adjustment so randomized fast cars do not make slower player cars unwinnable. Do not teleport opponents forward, skip their checkpoints, or grant physically impossible speed. Preserve opportunities to overtake and benefit from opponent mistakes.

If an opponent gets stuck, use bounded steering or reversing recovery through the existing physical world. A permanently disabled opponent stops making progress and cannot be credited with a finish.

### Grid and indicators

Place both opponents ahead of the player, preferably offset across available lanes. Stagger them when the road is narrow. Never force three cars abreast onto a road that cannot fit them.

Show a small, high-contrast downward arrow anchored in 3D above each opponent. It follows the physical car, scales naturally with distance, and is occluded by buildings along with the car. Add rival marks to the race map overlay. Remove all race marks when that car finishes, is wrecked, or otherwise leaves its racing role.

### Position and finishing order

All three racers follow the same ordered checkpoint rules. Rank racers by completed laps and checkpoints, then progress along the current course segment. Constrain segment projection to the racer's current part of the course so nearby parallel roads and overlapping loops cannot produce a false lead.

Record each racer's crossing of the final required checkpoint in simulation order. If multiple racers cross within one step, interpolate their crossing fractions to order them; use stable racer identity only for an exact tie.

An opponent that finishes before the player becomes ordinary traffic immediately, but retains its finishing order in temporary race state. When the player finishes, display **Finished 1st**, **Finished 2nd**, or **Finished 3rd** without waiting for other racers.

## 7. Navigation and HUD

### Direction arrow

Place a compact arrow approximately 32–40 pixels tall above the bottom control hints, centered on that bar and separated from it by a small gap. Aim it directly at the next checkpoint relative to the current camera heading. Smooth visual rotation without changing the actual target. It is a bearing indicator, not turn-by-turn street navigation.

Alongside it, show compact progress such as **2/3 · Checkpoint 4/10** and, for circuits, **Lap 1/2**. No elapsed time or best-time panel is needed. Respect narrow-window hint layout and the existing HUD visibility setting.

### Minimap and full map

Add a dedicated race overlay to both map views, separate from the existing GPS waypoint:

- Draw the authored course path in bright cyan with a dark outline for contrast.
- Make the remaining route prominent and completed portions subdued.
- Distinguish the next checkpoint, preview checkpoint, finish, and the two rivals.
- On circuits, retain the shared course line and show lap progress separately.
- If an ordinary GPS route is present, keep its state and visually prioritize the race overlay. Setting or clearing a GPS waypoint must not remove or modify the race course.

The race line represents the authored course, including its selected deviation. It must not recalculate into a shortcut that bypasses checkpoints. The player's direct-bearing arrow remains aimed at the next required checkpoint even when they leave the suggested streets.

Opening the full map keeps simulation, countdown, opponents, checkpoint detection, and police running. Preserve existing map input behavior, including its suspension of driving controls. A map teleport cancels the race before the teleport executes.

## 8. End Conditions and Cleanup

| Trigger | Race outcome | Existing game action |
| --- | --- | --- |
| Player crosses final required checkpoint | Show finishing place | Keep driving at the finish |
| Player exits the car | Cancel: left the car | Exit normally |
| Player switches to another vehicle or transportation mode | Cancel: changed transportation | Complete the existing switch |
| Police issue a citation | Cancel: citation received | Preserve the citation display and existing police resolution |
| Player clicks a map teleport | Cancel: teleported | Teleport normally |
| Player uses a Teleport menu destination | Cancel: teleported | Teleport normally |
| Player presses Ctrl+R | Replace with a different course | Run the new race start sequence |
| Player uses the existing game reset | Cancel silently | Run the existing reset unchanged |
| Split screen starts | Cancel: split screen started | Enter split screen normally |

Apply cancellation during both countdown and racing. A new pursuit, collision, missed checkpoint, opening the map, GPS waypoint edit, camera change, radio change, or HUD toggle does not cancel a race.

On finish or cancellation:

1. Release countdown locks and any race-specific control restrictions.
2. Remove arches, rival indicators, race map layers, and race HUD content.
3. Remove racing behavior from unfinished opponents and hand them back to ordinary traffic at their current locations and velocities, using a safe road-graph connection.
4. Leave the player in the position and vehicle resulting from the event that ended the race.
5. Drop temporary course, progress, and finishing-order state. Retain only the last course identity for in-session selection.

Do not despawn former opponents as part of race cleanup. Once ordinary traffic, they follow the game's normal distance-based recycling. Repeated restarts must not permanently grow the fleet: former opponents become recyclable NPCs, while exactly two current racers are protected from ambient recycling until their racing roles end.

Race cancellation must not overwrite a police citation notice. Show its reason in a separate compact race message or defer that message until the citation has had priority. Race cleanup must be safe to call more than once.

## 9. Integration with the Existing Game

### Relevant existing code

| File | Existing behavior | Proposed integration |
| --- | --- | --- |
| `Web/js/main.js` | Global shortcuts, `teleportTo`, mode changes, vehicle entry, reset, notices, frame loop | Connect race lifecycle to existing actions and update race progress each simulation step |
| `Web/js/controllers.js` | `teleportActiveTo`, `setMode`, current vehicle, motion and collisions | Preserve vehicle teleport placement; add a narrow countdown lock and reliable vehicle identity/change notification |
| `Web/js/traffic.js` | NPC fleet, lane graph, collisions, pursuits, citations, `resetPolice()` | Add two race-driver roles, release-to-traffic behavior, and an explicit citation event |
| `Web/js/wanted.js` | Offence record and wanted-star logic | Preserve existing rules; use police reset through the traffic system |
| `Web/js/road-network.js` | Drivable lanes and intersection connections | Validate authored routes, starts, and race-to-traffic handoffs |
| `Web/js/city-map.js` | GPS routes, minimap, full map | Add independent race path and marker rendering |
| `Web/index.html` | `hud-controls-hint` and existing HUD containers | Add the compact race HUD near the bottom hints |
| `Web/css/style.css` | HUD positioning and visibility | Style navigation, countdown, progress, results, and rival indicators |

Add `Web/js/race-courses.js` for authored course data and `Web/js/racing.js` for the race lifecycle, progress, standings, and presentation state. Keep traffic-specific steering and fleet ownership inside the traffic system rather than duplicating its vehicle engine.

### Event boundaries

- Distinguish race-start placement from player-triggered teleports. Route the former through the existing teleport method without triggering the cancellation hook intended for map and destination actions.
- Detect vehicle changes explicitly. The controller can restyle or replace a vehicle while retaining car mode, so mode change alone is insufficient.
- Emit a citation event at the point where police actually issue it. Do not infer citations by parsing notice text or watching stars disappear.
- Preserve existing callbacks when adding race subscribers; do not replace police, HUD, or transportation listeners.
- Evaluate cancellation events before awarding checkpoint progress in that simulation step. A citation or vehicle exit in the same step as a finish cancels the race.
- Use the existing simulation time step for countdown and progress. Map rendering must not own race advancement.
- Follow the repository's `hot(import.meta)` lifecycle conventions. Reinitialization must not duplicate shortcuts, opponents, HUD nodes, or callbacks.

## 10. State and Lifecycle

| State | Responsibilities | Next states |
| --- | --- | --- |
| Idle | Accept eligible Ctrl+R; no race overlays or driver roles | Preparing |
| Preparing | Select and validate another course and grid; stage resources | Countdown, or previous state on failure |
| Countdown | Lock starting cars; display 3–2–1–Go; watch cancellation triggers | Racing, Preparing, Idle |
| Racing | Drive opponents; check ordered arches; update standings and overlays | Preparing, Idle |

Finishing and cancellation are cleanup transitions back to Idle, with a short-lived result message. There is no result screen that freezes the world.

Keep course selection, racer identities, checkpoint occurrences, lap counts, finishing order, countdown state, and presentation references in memory only. Do not add race state to the existing player save. Existing free-roam saving behavior remains intact, so the player's normal position and current vehicle may still be saved by the game.

## 11. Implementation Sequence

1. Author and validate a small course catalog, including deviations and a two-lap loop.
2. Implement the lifecycle, Ctrl+R handling, existing teleport and police reset integration, and countdown lock.
3. Add ordered checkpoint triggers, lap progression, finish detection, and cancellation hooks.
4. Add randomized opponents using traffic-system race roles, standings, and the handoff back to ordinary NPC behavior.
5. Add arches, rival indicators, the bottom navigation HUD, and dedicated map overlays.
6. Drive every course and variation; tune spacing, grid fit, opponent pace, and visual scale.

## 12. Acceptance and Verification

### Gameplay acceptance

- Start in several car sizes and models, including a slow car and a vehicle with attached equipment. Confirm the same car and equipment arrive intact.
- Start while wanted. Confirm stars, record, cruiser pursuit, and pursuit helicopter clear; later offences can still produce a normal pursuit and citation.
- Confirm all three starting cars remain still until Go and ordinary exit and teleport controls still work during the countdown.
- Restart during countdown and mid-race. Confirm a different base course, exactly two current opponents, and no old race markers or locks.
- Drive authored deviations and a two-lap circuit. Confirm total target duration is approximately 2–3 minutes at a representative pace.
- Miss an arch, cross a later one, and return to the required arch from the opposite direction. Only the required arch advances progress.
- Cross an arch at high speed and drive under an arch located on an elevated road. Count the former once and reject the latter.
- Confirm both rivals advance through the same checkpoint sequence, can collide and overtake, and remain beatable in representative slow and fast cars.
- Finish ahead of both bots, between them, and behind both. Confirm the reported place, including a near-simultaneous finish.
- Exercise every cancellation trigger in Section 8. Confirm the existing action completes and all race restrictions and overlays are removed.
- Confirm ordinary NPC driving resumes for former rivals after finishing, cancellation, and restart.
- Open the full map during countdown and racing. Confirm the race continues, course overlays remain clear, and map teleporting cancels correctly.
- Confirm the arrow sits above the bottom hints, points directly toward the active arch as the camera rotates, and does not overlap nearby HUD panels at narrow widths.
- Confirm ordinary GPS routes, plain R radio controls, police notices, clean view, and non-racing transportation features retain their existing behavior.
- Reload the game and confirm no race resumes. Repeat starts and hot reloads to check for duplicate listeners, retained locks, or fleet growth.

### Focused automated checks

When implementation begins, add checks for course connectivity and variation validity, different-course selection, ordered checkpoint progression, direction-independent crossing, lap boundaries, standings and finish order, and idempotent cleanup. Keep vehicle feel, visual clarity, countdown collision behavior, and opponent competitiveness in the in-game driving pass.

This document is a design draft. Course geometry, balancing, and all gameplay changes remain to be implemented and validated.
