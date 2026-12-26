------------------------------ MODULE TraceCup ------------------------------
(* Each recorded run of src/organizer.js must be a behaviour of Cup.       *)
EXTENDS Cup, Sequences, CupData
VARIABLES ti, tj

Counts(seq) == [g \in Games |-> Cardinality({i \in 1..Len(seq) : seq[i] = g})]
TriesOf(seq) == [g \in Games |-> Cardinality({i \in 1..Len(seq) : seq[i] = g})]
Jobs(seq) == [w \in Lanes |-> seq[w + 1]]
AtNext(st) ==
  /\ up' = st.up /\ file' = Counts(st.file) /\ torn' = st.torn /\ done' = st.done
  /\ job' = Jobs(st.job) /\ tries' = TriesOf(st.tries) /\ halted' = st.halted
  /\ published' = st.published /\ act' = st.act

ScheduleMatches == Schedule = {<<g, First(g)>> : g \in Games}
TraceInit == ti \in 1..Len(Traces) /\ tj = 0 /\ Init
TraceNext ==
  \/ /\ tj < Len(Traces[ti]) /\ Next /\ AtNext(Traces[ti][tj + 1])
     /\ tj' = tj + 1 /\ ti' = ti
  \/ tj = Len(Traces[ti]) /\ published /\ UNCHANGED <<vars, ti, tj>>   \* every run must finish
TraceSpec == TraceInit /\ [][TraceNext]_<<vars, ti, tj>>
=============================================================================
