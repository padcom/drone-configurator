# Tools

Console utilities and checks that use the app's own code to look at one thing in isolation, away from the window. Each is a
Pikoc program in its own folder, a member of the workspace (`project.json`), so it builds against the same `pikoc-mavlink`
as the backend.

[common](common/index.pi) (`drone-configurator/tools-common`) is what they share: the link to a vehicle, opened and brought
up as the backend does (it imports the backend's `heartbeat.pi`), a parameter download as the backend makes it, logging, and
a serial port for a flight controller on USB on Linux and macOS (`padcom/serialport`, the app's, is Linux only so far).
Every tool takes the same link options: `--usb [device]`, `--udp [host:]port`, `--udp-client host:port`, `--tcp host:port`,
`--sim` and `--wait S`.

| Tool | What it checks |
|---|---|
| [download-params](download-params/README.md) | How the parameters download from a vehicle: FTP or the list, the progress, how long, and restarts on a timeout |
| [check-elrs](check-elrs/README.md) | Whether a flight controller is set up for an ExpressLRS receiver in MAVLink mode, and for MAVLink FTP |

Build one with `pikoc build` in its folder (the program is written next to its `main.pi`), or build and run it with
`pikoc run -- <arguments>`.
