# Instructor notes

These notes cover tabs 1–17: number systems, gates, combinational logic and timing (tabs 1–7), sequential logic (8–10), the simulated microcontroller (11–15), and the tiny CPU and sandbox (16–17). They are written for the instructor and TAs.

The answer notes below are visible to anyone who opens the repository. If that matters for graded work, use the variations listed under each tab instead of the default challenges.

## Ways to use the challenges

- **Homework check:** students click Export JSON after passing a challenge and upload the file. It records the tab state and `challengePassed: true`. The site has no server, so a student who wants to can edit the file or their browser storage. A link that already contains the answer does not tick the challenge, but treat the export as a low-stakes self-check, not proof. For graded work, ask for the reasoning too, or use the variations below.
- **Starting points:** set up a tab, click Copy link and post the link. Students open the tab already configured.
- **Lab reports:** Export CSV gives the truth table or waveform data, ready to plot.

## 1. Binary, hex and two's complement

**Goals:** read one bit pattern four ways; negate in two's complement; tell carry (C) from overflow (V).

**In class:** start at 0111 1111 (127) and add 1. The signed reading jumps to −128 with V = 1. Then try 1111 1111 + 1: C = 1, V = 0, and the signed answer (0) is right.

**Challenge note:** A = −42 is 0xD6. Any positive B from 42 to 127 sets C without V.

**Variations:** use 16 bits and −1000; find two negative numbers whose sum overflows; explain why arithmetic right shift keeps the sign.

## 2. Fixed and floating point

**Goals:** decode IEEE-754 fields by hand; explain why 0.1 is not exact; compare floating point (relative precision) with fixed point (absolute precision).

**In class:** step the exponent in half precision and watch "gap to next value" double each time. Store 0.1, then 0.2, then 0.3, and compare the stored values with the typed ones.

**Challenge note:** the smallest normal half is 0x0400 (exponent field 00001, mantissa 0) = 2^−14. 0.1 is stored as 0.0999755859375. The jump buttons do not count toward the challenge; the bits must be toggled.

**Variations:** find the first positive integer that half precision cannot store exactly (2049, which rounds to 2048); choose a Q format for a sensor in the range ±4 with resolution better than 0.01.

**Link forward:** fp16, bfloat16 and int8 in the ML unit; quantization noise in DSP.

## 3. Gates and CMOS

**Goals:** truth tables of the seven gates; CMOS pull-up and pull-down networks; why CMOS gates invert.

**In class:** on NAND, set A = 1, B = 0. One PMOS pulls Y up and the NMOS stack is broken, which leaves a floating middle node (orange). Tie this back to the MOSFET-as-switch idea from the LED I–V lab.

**Challenge note:** the mystery gate is random for each student and is scrambled in the shared link. A good strategy question: what is the fewest rows needed to tell all six apart? Answer: three, namely 00, 11, and either 01 or 10. No pair of rows separates all six. Rows 01 and 10 always give the same output, because all six gates are symmetric. A guess passes only if the rows already tried rule out every other gate; a wrong or lucky guess explains which row would have told them apart and brings a new mystery gate, so clicking through the six names does not work.

## 4. Boolean algebra and K-maps

**Goals:** minterms and Σm notation; grouping on a K-map, including wrap-around and don't cares; checking an answer for correctness and minimality.

**In class:** load the challenge function, then reveal the solution to show the four-corner group B'D'. Then click a corner cell to 0 and watch the minimal form change.

**Challenge note:** F = B'D' + BD (that is, B XNOR D), 2 terms, 4 literals. The checker accepts any equivalent sum of products with that cost.

**Variations:** students can type any textbook function into "Your answer" and use "Set F from my expression" to load it. The tab then checks their hand minimization. The checker reports which minterms are wrong, which gives feedback without giving away the answer.

## 5. Mux, decoder and 7-segment

**Goals:** multiplexers as data selectors; decoders as address selectors; one display as seven separate Boolean functions.

**In class:** choose segment e, switch between Hex and BCD, and click "Minimize segment e in the K-map tab". BCD mode makes inputs 10–15 don't cares, and the expression drops from B'D' + CD' + AC + AB (hex) to B'D' + CD' (BCD).

**Variations:** minimize every segment in BCD mode and count the total literals; build XOR from a 4:1 mux by wiring constants to D0–D3.

## 6. Adders

**Goals:** half adder vs full adder; propagate and generate; ripple-carry delay grows with width.

**In class:** in the ripple view, set A = 1111, B = 0000 and toggle C0. The carry visibly ripples through all four stages (16 ns).

**Challenge note:** the worst single-input change takes **19 ns**, not 16. Toggling A0 or B0 while A ⊕ B = 1 in bits 1–3 and C0 = 1 sends the change through stage 0's XOR (3 ns) before the carry chain starts. For example, A = 0000, B = 1110, C0 = 1, then toggle A0. The tab finds this by searching every state exhaustively. It is a good prompt for "is the textbook worst case really the worst?"

**Link forward:** carry-lookahead and the critical path in computer architecture.

## 7. Timing and hazards

**Goals:** propagation delay; static-1 hazards; the consensus theorem as a fix.

**In class:** with B = C = 1, drop A from 1 to 0 and point to the shaded glitch on F. Move the NOT delay slider and show that the glitch width equals the inverter delay. Then add BC and repeat.

**Delay models:** the tab starts with transport delay, where every pulse gets through. Ticking *Inertial delay* makes each gate ignore pulses shorter than its own delay, which is closer to real gates: with NOT = 1 and OR = 3 the glitch disappears without the consensus term. Good discussion point: the hazard is still in the logic, and a slightly slower inverter brings it back.

**Challenge note:** the hazard appears only when A falls with B = C = 1. A rising A does not glitch with equal AND delays, because AB turns on before A'C turns off. Ask students to explain why.

**Link forward:** clocked design hides most glitches. They still matter on asynchronous inputs, such as microcontroller interrupt pins (tab 13).

## 8. Latches and flip-flops

**Goals:** feedback as memory; why S = R = 1 is forbidden; latch (level) vs flip-flop (edge); why synchronous design uses edges.

**In class:** start the SR latch and point at the hatched X: a fresh latch holds an unknown value. Set it, release S, and show it holds. Then S = R = 1 and "Release S and R together": the gate-level simulation oscillates for ever because the two gates are identical. That is the cleanest way in to metastability and synchronizers.

**Challenge note:** two parts. Oscillate the SR latch, then on the D flip-flop: D = 1, clock pulse, D = 0, with no further clock. Q must stay 1. The tab records both parts, so students can do them in either order.

## 9. Registers, counters and shift registers

**Goals:** registers with load enable; synchronous vs ripple counters; shift registers as serial-to-parallel converters.

**Challenge note:** 0111 → 1000 and 1111 → 0000 each pass through three wrong values in the ripple counter (2 ns apart). Students can reach one by clocking 8 times from 0.

**Discussion:** which wrong value would fool a circuit that detects "count = 0"? (0111 → 1000 passes through 0000.)

## 10. Finite state machines

**Goals:** state diagrams and state tables; Moore vs Mealy; completeness and determinism; testing with sequences.

**In class:** run the robot. Then delete the `L'R` transition: a bump on the right side alone no longer leads anywhere, so after such a bump the robot keeps pushing in FWD (the trace shows R = 1 with no state change), and the editor lists that input combination as a gap. Then use the traffic light to show a Moore machine waiting on its inputs. In the vending machine (Mealy), set N and D together: the tab warns that no transition matches, so the next clock keeps the state and outputs 0, losing both coins. The design assumes one coin per clock; adding an `N D` transition is a good exercise.

**Challenge note:** a minimal overlapping 101 detector has 4 states as Moore and 3 as Mealy. The checker runs every input string up to 9 bits, so a machine that forgets overlaps (10101) fails with a counterexample. It accepts any correct machine, minimal or not.

**Variations:** detect 110 or 1011; make the robot back up for longer; add a "stuck" state that triggers after several bumps in a row.

## 11. GPIO registers

**Goals:** DDR, PORT and PIN registers; pull-ups and floating inputs; bit masks with |=, &= ~ and ^=.

**Challenge note:** start is DDRB = 0x80, PORTB = 0x80 (pin 7 drives a buzzer). One answer: `DDRB |= 0x0F;` then `PORTB |= (1 << 1) | (1 << 3) | (1 << 6);` giving DDRB = 0x8F, PORTB = 0xCA. Writing `DDRB = 0x0F` turns the buzzer off, and the check says so.

**Note on names:** the register names are AVR's (as on the Arduino Uno). Other families, such as ARM and ESP32, use different register names for the same three ideas.

## 12. Timers and PWM

**Goals:** a timer is a counter; f_PWM = f_clk / (prescaler × (TOP + 1)); duty = (OCR + 1) / (TOP + 1), the AVR fast-PWM rule (the tab says so); the resolution vs frequency trade-off.

**Challenge note:** with the 8-bit timer the only way to 1 kHz is prescaler 64 and TOP 249; OCR 61 or 62 is within 1% of 25% (24.8% and 25.2%). The 16-bit timer also allows prescaler 8 with TOP 1999 (OCR 499), or prescaler 1 with TOP 15999 (OCR 3999).

**Exercise:** the motor panel is a first-order model. Ask students to find the lowest PWM frequency that keeps ripple under 2% for the 40 ms motor.

## 13. Polling, interrupts and debouncing

**Goals:** contact bounce; interrupt vs polling trade-offs; three debouncing methods and why one fails.

**Challenge note:** the bounce is seeded, so every student gets the same 10 presses (18 ms to 140 ms long, 40 to 60 ms apart). A count only scores if it happens while the button is held. Working settings: stable-for-T from 1 to 14.5 ms, polling every 5 to 37 ms, an RC time constant of 1 to 14 ms. **Lockout never works:** a lockout long enough to cover the 140 ms press's release bounce also swallows a later press. (Around 70 ms the total comes out as 10, but some counts land on releases; the per-press table shows it.) That is the intended discussion.

## 14. Serial: UART, I²C, SPI

**Goals:** asynchronous framing; least significant bit first; why baud rates must match; addressing and acknowledgement in I²C; SPI modes.

**In class:** drag the receiver clock error until the dots turn red, and read the tolerance (about ±5% for 8N1). Then turn I²C's ACK off to show what a missing device looks like on the wire.

**Challenge note:** the mystery character is random per student, uses even parity, and is scrambled in shared links. A common wrong answer comes from reading the bits MSB first; the check recognizes this and says so.

## 15. ADC and DAC

**Goals:** LSB size and quantization error; the 6 dB-per-bit rule; Nyquist and aliasing; successive approximation as a binary search.

**In class:** in Sampling, set the signal to 900 Hz with a 1 kHz sample rate: the samples trace a 100 Hz wave. Ask what an anti-aliasing filter would have to do.

**Challenge note:** 2.30 V on 8 bits with Vref 5 V is code 117 = 0111 0101, so the decisions are clear, keep, keep, keep, clear, keep, clear, keep. Each wrong call is flagged after the fact, not before.

## 16. Tiny CPU

**Goals:** the stored-program idea; fetch and execute as register transfers; how the earlier tabs (counter, registers, decoder, adder, FSM) combine into a computer.

**In class:** load "Add two numbers" and press Clock 15 times (LDA 4, ADD 5, OUT 3, HLT 3), narrating each transfer: T0 and T1 are the same for every instruction, and the execute steps depend on the opcode. Then toggle a bit of the memory byte at address 1 to turn `ADD 5` into `SUB 5`, press Reset and run it again: the program is just data.

**Design note:** this follows the SAP-1, with two changes for teaching. There are more instructions (SUB, logic, SHL, conditional jumps), and `LDA` and `LDI` set the Z flag, so `LDA x` then `JZ` branches on the value just loaded. Say so if students compare it with a textbook SAP-1.

**Challenge note:** the check loads whatever is in memory and runs it with n = 0, 1, 2, 3, 5, 7, 10, 15 and 22 placed at address 15 (22 gives 253, the largest that fits in a byte). A reference solution in 13 bytes:

```
loop: LDA 15
      JZ done
      ADD sum
      STA sum
      LDA 15
      SUB one
      STA 15
      JMP loop
done: LDA sum
      OUT
      HLT
one:  DB 1
sum:  DB 0
```

The common bug is forgetting n = 0. The check names the failing n.

**Variations:** count the clocks a program takes and predict them first (3 to 5 per instruction, shown in the instruction-set table); write multiply with fewer bytes; use SHL to multiply by 8.

## 17. Sandbox

**Goals:** design from a specification; universality of NAND and NOR; seeing feedback turn logic into memory.

**How it simulates:** zero delay, iterated to a fixed point from the previous values, so latches hold. Gate outputs start at X until something sets them; D flip-flops power up at 0, as FPGA registers do. For delays and glitches, point students back to tabs 6 to 8.

**Races:** with no delays, the order in which gates update stands in for which one is faster. The sandbox settles twice, in opposite orders, and any output that differs is shown as X with a race warning. To show it, build the NOR latch with S and R both wired to one switch: turning that switch on gives Q = Q' = 0, and turning it off releases both at once, so Q becomes X. Two separate switches never race, because each flip settles before the next.

**Tasks and reference answers** (the check reports when a design uses more parts than needed):

| Task | Allowed | Fewest parts | Reference |
|------|---------|--------------|-----------|
| XOR from NAND | NAND | 4 | N1 = NAND(A, B); Y = NAND(NAND(A, N1), NAND(B, N1)) |
| Half adder | any gate | 2 | S = XOR(A, B), C = AND(A, B) |
| 2:1 mux | AND, OR, NOT | 4 | Y = OR(AND(A, NOT S), AND(B, S)) |
| Majority | any gate | 5 | Y = AB + AC + BC as three ANDs and two ORs |
| SR latch | NOR | 2 | Q = NOR(R, Q'), Q' = NOR(S, Q) |
| Clock ÷ 2 | DFF, NOT | 1 | D flip-flop with Q' wired to D |

The SR latch check drives a fixed sequence (set, hold, reset, hold, set, hold), so a circuit without feedback fails it. The divider check pulses the clock six times and expects Q to change every time.

**Saving and sharing:** a circuit lives in the page's link, so Copy link shares it and Export JSON downloads it for submission. There is no undo, so suggest copying the link before big changes.

**Known limits:** parts are placed in a grid and wires are routed simply, so students should drag parts into a tidy layout. Wiring is by mouse or touch only; on a phone it works but the pins are small.
