------------------------------- MODULE Match -------------------------------
(***************************************************************************)
(* The match loop in src/engine.js: who is asked, when a turn is played,   *)
(* and how a match ends. Pokemon Showdown decides what happens inside a    *)
(* turn, so that part is any outcome the rules of the format allow:        *)
(*  - each side loses at most its active Pokemon per commit, because a     *)
(*    fainted Pokemon must be replaced before play goes on;                *)
(*  - at most one Baton Pass per side per turn also asks for a switch;     *)
(*  - if both sides run out together, Gen 3 calls it a tie.                *)
(* Bots are any code at all: each answers legally or fails (crash, illegal *)
(* choice, timeout). A failure becomes a fallback choice.                  *)
(***************************************************************************)
EXTENDS Integers, FiniteSets

CONSTANTS Pick, MaxTurns
ASSUME Pick \in Nat \ {0} /\ MaxTurns \in Nat \ {0}

Sides == {0, 1}
Tie   == 2
Open  == 3        \* no result yet

VARIABLES
  phase,   \* "teampreview", "move", "switch", or "over" once a side is out
  turn, alive,
  needs,   \* sides that must choose now
  got,     \* [Sides -> {"none", "bot", "fallback"}]
  passes,  \* Baton Passes this turn
  winner, capped,
  act      \* ghost: the last step

vars == <<phase, turn, alive, needs, got, passes, winner, capped, act>>
Nobody == [s \in Sides |-> "none"]

Init ==
  /\ phase = "teampreview" /\ turn = 0 /\ alive = [s \in Sides |-> Pick]
  /\ needs = Sides /\ got = Nobody /\ passes = 0
  /\ winner = Open /\ capped = FALSE /\ act = "start"

Playing == phase # "over" /\ turn <= MaxTurns
Ready   == \A s \in needs : got[s] # "none"

Answer(s, how) ==
  /\ Playing /\ s \in needs /\ got[s] = "none"
  /\ got' = [got EXCEPT ![s] = how]
  /\ act' = "answer"
  /\ UNCHANGED <<phase, turn, alive, needs, passes, winner, capped>>

NextTurn ==
  /\ phase' = "move" /\ turn' = turn + 1 /\ needs' = Sides /\ passes' = 0

Commit ==
  /\ Playing /\ Ready
  /\ got' = Nobody /\ act' = "commit"
  /\ UNCHANGED <<winner, capped>>
  /\ IF phase = "teampreview" THEN NextTurn /\ UNCHANGED alive
     ELSE \E Faint \in SUBSET Sides, Pass \in SUBSET Sides :
       LET left == [s \in Sides |-> IF s \in Faint THEN alive[s] - 1 ELSE alive[s]] IN
       /\ Faint \cap Pass = {} /\ Cardinality(Pass) <= 1
       /\ alive' = left
       /\ IF \E s \in Sides : left[s] = 0
          THEN /\ Pass = {} /\ phase' = "over" /\ needs' = {}
               /\ UNCHANGED <<turn, passes>>
          ELSE IF Faint \cup Pass # {}
          THEN /\ \A s \in Pass : left[s] > 1
               /\ passes + Cardinality(Pass) <= 2
               /\ phase' = "switch" /\ needs' = Faint \cup Pass
               /\ passes' = passes + Cardinality(Pass) /\ UNCHANGED turn
          ELSE NextTurn

Finish ==
  /\ winner = Open /\ ~Playing
  /\ act' = "result"
  /\ capped' = (phase # "over")
  /\ winner' \in {w \in {0, 1, Tie} :
       IF phase = "over"
       THEN w = IF alive[0] = 0 /\ alive[1] = 0 THEN Tie ELSE IF alive[0] = 0 THEN 1 ELSE 0
       ELSE \* the turn limit: most Pokemon, then most HP (not modelled, so any result)
            /\ alive[0] > alive[1] => w = 0
            /\ alive[1] > alive[0] => w = 1}
  /\ UNCHANGED <<phase, turn, alive, needs, got, passes>>

Next ==
  \/ \E s \in Sides, how \in {"bot", "fallback"} : Answer(s, how)
  \/ Commit
  \/ Finish

Rest == winner # Open /\ UNCHANGED vars   \* a finished match is not a deadlock
Spec == Init /\ [][Next \/ Rest]_vars
LiveSpec == Spec /\ WF_vars(Next)

---------------------------------------------------------------------------
TypeOK ==
  /\ phase \in {"teampreview", "move", "switch", "over"}
  /\ turn \in 0..MaxTurns + 1 /\ alive \in [Sides -> 0..Pick]
  /\ needs \subseteq Sides /\ got \in [Sides -> {"none", "bot", "fallback"}]
  /\ winner \in {0, 1, Tie, Open} /\ capped \in BOOLEAN

SomeoneToAsk == Playing => needs # {}
NoStrayAnswers == \A s \in Sides : got[s] # "none" => s \in needs
StillStanding == phase # "over" => \A s \in Sides : alive[s] > 0

WinnerRight ==
  winner # Open =>
    /\ ~capped => (winner = Tie <=> alive[0] = 0 /\ alive[1] = 0)
    /\ ~capped /\ winner \in Sides => alive[winner] > 0 /\ alive[1 - winner] = 0
    /\ capped => turn = MaxTurns + 1 /\ alive[0] > 0 /\ alive[1] > 0
    /\ capped /\ winner \in Sides => alive[winner] >= alive[1 - winner]

\* Nothing in the battle moves until every side asked has chosen. Spelled out
\* rather than using Ready, so a mistake in Ready can't hide itself.
AllChose == \A s \in needs : got[s] \in {"bot", "fallback"}
BothChooseFirst == [][<<phase, turn, alive>>' # <<phase, turn, alive>> => AllChose]_vars
\* A choice can't be changed once made.
ChoicesStick == [][\A s \in Sides : got[s] # "none" => got'[s] = got[s] \/ (AllChose /\ got' = Nobody)]_vars
NobodyRevives == [][\A s \in Sides : alive'[s] <= alive[s]]_vars
ResultIsFinal == [][winner # Open => UNCHANGED vars]_vars
\* Every match ends, even if both bots fail every single time.
Termination == <>(winner # Open)
=============================================================================
