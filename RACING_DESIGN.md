# Timed Run Feature Design

Updated: December 10, 2026. Keyboard controls, single player.

## 1. Player Experience

While driving an eligible car, press **Ctrl+R** to start a solo **Timed Run** in the same car. The game selects another authored route, teleports the current car to its start, clears the existing wanted record once, and locks the car through **3–2–1–Go**. There are no opponent cars, opponent markers, standings, or rewards.

The stopwatch starts at Go. Follow the large neon blue checkpoint domes in order to finish. The result uses the existing finish notice, displaying **Finished · m:ss.ss**. Run state and times are not saved.

The game loads into the blue supercar with NOS; hold Shift to boost. Starting a timed run preserves whichever car the player is currently driving, including its attached equipment.

## 2. Landmark Routes

Runs are long, directional trips between recognizable parts of the city. Briarwood, the Big House, North Campus, and the Huron River provide destinations and intermediate stops. The current catalog has twelve routes measuring approximately 7–10.6 km. The airstrip has no connected road in the driving graph, so southern starts use Briarwood. Downtown and central campus form portions of these journeys rather than the complete course.

Routes use predefined geographic waypoints and authored alternatives, resolved through the current legal road graph. Variations change the streets taken while maintaining a substantial travel distance. Starts and destinations must have connected road access; routes do not promise access through an airport fence or across an inaccessible landmark footprint.

Every course is point-to-point and driven once. Reject repeated route edges and finishes near the start. Enforce minimum course lengths and a bounded ratio between travel distance and endpoint separation to prevent short runs and unnecessary circuits. Ctrl+R selects a different course group, with a randomized variation.

## 3. Checkpoints and Navigation

Checkpoint domes rest on the road and are at least twelve metres across and six metres high. Wider roads and vehicles can enlarge them. A player must cross each required dome, from either direction; later checkpoints do not count early. Swept crossing detection handles high speed and rejects crossings on another road deck.

Show the active dome brightly and a faint preview of the next one. Space checkpoints regularly, with an early first checkpoint and checkpoints at changes in the journey. The final arch ends the route.

Above the bottom hints, display **Timed Run**, the route name, elapsed time, checkpoint progress, and distance to the next arch. A small arrow points directly toward that arch. The minimap and full map highlight the remaining course and its finish independently of ordinary GPS navigation. There are no lap or rival indicators.

## 4. Traffic and Police

Reduce ordinary traffic by approximately 75% in a 40-metre corridor around the active route. The decision is stable per pooled car. Filter new spawns and recycle eligible existing cars away from the player and out of view. Other road decks retain their traffic. Preserve police, pursuit units, buses, emergency services, and other specialist transportation systems. Restore normal population rules on every completion, cancellation, restart, or disposal.

Starting a run clears police stars, the record, pursuit, and helicopter once. After Go, actual driving offences can raise wanted stars and initiate pursuit. Opening the map and collecting checkpoints do not clear the police.

At high wanted levels, distant, unseen cruisers stranded off-road or in a connector can be reassigned through existing police placement methods. They must not occupy all dispatch slots indefinitely while leaving the player without pursuers. A citation requires the actual pull-over condition to remain true.

## 5. Completion and Cancellation

Finishing the last ordered arch stops the stopwatch at the fractional crossing time and displays **Finished · m:ss.ss** using the existing result notice.

Receiving a citation cancels the run and displays **Run failed · Citation received** in that same result style. Police still issue and process the citation normally.

Exiting the car, replacing the vehicle, changing transportation, map-click teleporting, or choosing a destination teleport ends the run with a brief reason. The existing action completes normally, and the player remains where that action places them. Opening the full map continues the countdown and stopwatch. Starting split screen cancels the single-player run.

## 6. Startup and Lifecycle

Validate the complete route, finite checkpoint geometry, finish, road connectivity, road closures, and starting footprint before teleporting. Reject invalid or unavailable courses with a clear notice instead of starting without navigation. Check that the solo session actually begins before enabling its traffic profile or showing a successful start notice.

State transitions are Idle → Countdown → Running → Idle. Ctrl+R during Countdown or Running silently ends the previous run and begins a fresh countdown on another course. Reset elapsed time and checkpoint progress. Restore locks, navigation, traffic density, and subscriptions on every cleanup path.

Use simulation time rather than the world clock or renderer clock for stopwatch results. Exclude countdown time, interpolate the final crossing, and process cancellation before awarding a same-step finish. Retain existing teleport, vehicle-change, and citation hooks without replacing other listeners.

## 7. Verification

Use syntax checks and focused data checks during routine edits. Manual driving validates route length, direction, landmark access, checkpoint visibility, traffic density, and sustained police pressure. Existing focused unit tests remain available for lifecycle and calculation changes; do not rerun the full suite for every update.

For a manual pass, start several successive courses, confirm each has a visible first goal and map route, finish a run, trigger a citation, open the full map, restart mid-run, and use each teleport control. At five stars, drive far enough to leave the original responders behind and confirm the response continues.
