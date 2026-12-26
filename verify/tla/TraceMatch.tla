----------------------------- MODULE TraceMatch -----------------------------
(* Each recorded match from src/engine.js must be a behaviour of Match.    *)
(* A step the spec can't reproduce is reported by TLC as a deadlock.       *)
EXTENDS Match, Sequences, MatchData
VARIABLES ti, tj

At(st) ==
  /\ phase = st.phase /\ turn = st.turn /\ alive = [s \in Sides |-> st.alive[s + 1]]
  /\ needs = st.needs /\ got = [s \in Sides |-> st.got[s + 1]]
  /\ winner = st.winner /\ capped = st.capped /\ act = st.act
AtNext(st) ==
  /\ phase' = st.phase /\ turn' = st.turn /\ alive' = [s \in Sides |-> st.alive[s + 1]]
  /\ needs' = st.needs /\ got' = [s \in Sides |-> st.got[s + 1]]
  /\ winner' = st.winner /\ capped' = st.capped /\ act' = st.act

\* The engine may not accept what the bot got wrong, nor refuse what it got right.
Judged(st) == st.act = "answer" => st.got[st.side + 1] = IF st.did = "legal" THEN "bot" ELSE "fallback"

TraceInit == ti \in 1..Len(Traces) /\ tj = 1 /\ passes = 0 /\ At(Traces[ti][1])
StartLegal == tj = 1 => Init   \* an invariant, so a bad start can't be skipped silently
TraceNext ==
  \/ /\ tj < Len(Traces[ti]) /\ Next
     /\ AtNext(Traces[ti][tj + 1]) /\ Judged(Traces[ti][tj + 1])
     /\ tj' = tj + 1 /\ ti' = ti
  \/ tj = Len(Traces[ti]) /\ winner # Open /\ UNCHANGED <<vars, ti, tj>>
TraceSpec == TraceInit /\ [][TraceNext]_<<vars, ti, tj>>
=============================================================================
