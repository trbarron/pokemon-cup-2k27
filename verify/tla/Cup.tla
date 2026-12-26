-------------------------------- MODULE Cup --------------------------------
(***************************************************************************)
(* The tournament organizer in src/organizer.js. A game's result depends   *)
(* only on its schedule entry (matches replay identically), so the spec    *)
(* tracks which games have results rather than what they are.              *)
(* Workers can die at any time. So can the organizer, which loses its      *)
(* memory but not its results file, and may leave half a line behind.      *)
(* A lock file keeps a second organizer out, so there is only one here.    *)
(***************************************************************************)
EXTENDS Integers, FiniteSets

CONSTANTS Entries,     \* 0..Entries-1
          PerPairing, Workers, MaxTries,
          MaxFaults    \* deaths of any kind (model checking only)
ASSUME Entries >= 2 /\ PerPairing > 0 /\ PerPairing % 2 = 0 /\ MaxTries > 0

Lanes == 0..Workers - 1
Games == {g \in (0..Entries-1) \X (0..Entries-1) \X (0..PerPairing-1) : g[1] < g[2]}
Idle  == <<>>
First(g) == IF g[3] % 2 = 0 THEN g[1] ELSE g[2]   \* who is side 0

VARIABLES
  up,         \* the organizer is running
  file,       \* [Games -> Nat]: complete result lines per game, on disk
  torn,       \* half a line at the end of the file
  done,       \* games the organizer believes are finished
  job,        \* [Lanes -> Games \cup {Idle}]
  tries,      \* [Games -> Nat]: failures since the organizer started
  halted,     \* a game failed too often
  published, faults,
  act         \* ghost: the last step

vars == <<up, file, torn, done, job, tries, halted, published, faults, act>>
OnDisk == {g \in Games : file[g] > 0}
Blank  == /\ done' = {} /\ job' = [w \in Lanes |-> Idle]
          /\ tries' = [g \in Games |-> 0] /\ halted' = FALSE
Running == {job[w] : w \in Lanes} \ {Idle}

Init ==
  /\ up = FALSE /\ file = [g \in Games |-> 0] /\ torn = FALSE /\ done = {}
  /\ job = [w \in Lanes |-> Idle] /\ tries = [g \in Games |-> 0]
  /\ halted = FALSE /\ published = FALSE /\ faults = 0 /\ act = "init"

Start ==    \* read the file, cut off any half line
  /\ ~up /\ ~published
  /\ up' = TRUE /\ torn' = FALSE /\ act' = "start"
  /\ done' = OnDisk /\ job' = [w \in Lanes |-> Idle]
  /\ tries' = [g \in Games |-> 0] /\ halted' = FALSE
  /\ UNCHANGED <<file, published, faults>>

Assign(w) ==
  /\ up /\ ~halted /\ job[w] = Idle
  /\ \E g \in Games \ (done \cup Running) : job' = [job EXCEPT ![w] = g]
  /\ act' = "assign"
  /\ UNCHANGED <<up, file, torn, done, tries, halted, published, faults>>

FinishGame(w) ==
  /\ up /\ job[w] # Idle
  /\ file' = [file EXCEPT ![job[w]] = @ + 1]
  /\ done' = done \cup {job[w]} /\ job' = [job EXCEPT ![w] = Idle]
  /\ act' = "finish"
  /\ UNCHANGED <<up, torn, tries, halted, published, faults>>

WorkerDies(w) ==
  /\ up /\ job[w] # Idle /\ faults < MaxFaults /\ faults' = faults + 1
  /\ tries' = [tries EXCEPT ![job[w]] = @ + 1]
  /\ halted' = (halted \/ tries'[job[w]] >= MaxTries)
  /\ job' = [job EXCEPT ![w] = Idle]
  /\ act' = "lost"
  /\ UNCHANGED <<up, file, torn, done, published>>

OrganizerDies ==
  /\ up /\ faults < MaxFaults /\ faults' = faults + 1
  /\ up' = FALSE /\ Blank
  /\ torn' \in IF Running = {} THEN {FALSE} ELSE {TRUE, FALSE}
  /\ act' = "crash"
  /\ UNCHANGED <<file, published>>

Stop ==     \* after halting, once running games are in
  /\ up /\ halted /\ Running = {}
  /\ up' = FALSE /\ Blank /\ act' = "stop"
  /\ UNCHANGED <<file, torn, published, faults>>

Publish ==
  /\ up /\ ~published /\ done = Games
  /\ published' = TRUE /\ act' = "publish"
  /\ UNCHANGED <<up, file, torn, done, job, tries, halted, faults>>

Steady == Start \/ Stop \/ Publish \/ \E w \in Lanes : Assign(w) \/ FinishGame(w)
Next == ~published /\ (Steady \/ OrganizerDies \/ \E w \in Lanes : WorkerDies(w))
Rest == published /\ UNCHANGED vars
Spec == Init /\ [][Next \/ Rest]_vars
LiveSpec == Spec /\ WF_vars(~published /\ Steady)

---------------------------------------------------------------------------
OneResultEach  == \A g \in Games : file[g] <= 1
NeverTwiceAtOnce == \A v, w \in Lanes : v # w /\ job[v] # Idle => job[v] # job[w]
NoReplays      == Running \cap OnDisk = {}
MemoryIsDurable == up => done = OnDisk        \* a result only counts once it is on disk
NothingAfterHalfALine == up => ~torn
PublishedMeansAll == published => OnDisk = Games

\* The schedule itself: everyone plays everyone equally, and goes first equally often.
Plays(e)  == {g \in Games : e \in {g[1], g[2]}}
Fair == \A e \in 0..Entries-1 :
  /\ Cardinality(Plays(e)) = (Entries - 1) * PerPairing
  /\ 2 * Cardinality({g \in Plays(e) : First(g) = e}) = Cardinality(Plays(e))

ResultsAreKept == [][\A g \in Games : file'[g] >= file[g]]_vars
\* However the deaths fall, the Cup finishes.
Finishes == <>published
=============================================================================
