# download-params

Downloads a vehicle's parameters the way drone-configurator does, and says how it went:

- **which method** was used: FTP (`@PARAM/param.pck`) or the list (`PARAM_REQUEST_LIST`), and why FTP wasn't used when it
  wasn't (`unsupported`, `timeout`, `protocol`, `incomplete`, `disabled`);
- **the progress**: bytes of the parameter file for FTP, parameters for the list (one line rewritten on a terminal, a line
  every 10% when the output is piped);
- **how long** the complete list took, and over several runs the fastest, average and slowest.

A **timeout restarts the download** and is logged with its reason:

- FTP timed out (no answer, or no free session) and the list was used instead;
- the list stayed incomplete (parameters still missing after the retries, or no answer at all);
- nothing arrived for `--stall` seconds (the download is cancelled first);
- with `--method ftp`, FTP failed with `FTP_TIMEOUT` or `FTP_NO_SESSIONS`.

Any other error ends it. The exit code is 0 when every run completed, 1 otherwise.

## Same code as the app

It connects (through `../common`) as `apps/backend/connection.pi` does: a `MavLinkRouter`, heartbeats as the ground station (system 255, component
191, imported from `apps/backend/heartbeat.pi`), the first autopilot heard, then `AUTOPILOT_VERSION` for the parameter
encoding and the capabilities. It downloads as `apps/backend/params.pi` does: pikoc-mavlink's `ParamDownload` with the same
options (`withDefaults`, the capabilities when they were read).

One difference: after FTP times out, the app uses the list for its next download. This tool tries the same method on every
attempt, because what it checks is whether FTP works.

## Running

```sh
cd tools/download-params
pikoc build
./main                                   # listen on UDP 0.0.0.0:14550 (SITL, MAVESP8266, a router's udpclient)
./main --udp 14551 --runs 5              # five downloads in a row, timed
./main --usb --method ftp                # the flight controller on USB
./main --udp-client 192.168.4.1:14555    # send to a vehicle that listens
./main --tcp 127.0.0.1:5760              # SITL's TCP port
./main --method ftp                      # FTP only: its failure is the error, not a fallback
./main --sim --sim-ftp silent            # the app's simulator with an FTP server that never answers
```

From the repo root: `pnpm download-params <arguments>` (it builds and runs it).

| Option | |
|---|---|
| `--usb [device]` | a flight controller on USB (default: the first `/dev/cu.usbmodem*` or `/dev/ttyACM*`) |
| `--udp [host:]port` | listen for the vehicle (the default, `0.0.0.0:14550`) |
| `--udp-client host:port` | send to a vehicle that listens |
| `--tcp host:port` | connect to a vehicle that listens |
| `--sim` | the app's simulated vehicle, in the same process |
| `--method auto\|ftp\|list` | how to download (default `auto`, as the app does) |
| `--runs N` | complete downloads to make, one after another (default 1) |
| `--attempts N` | tries for each download before giving up (default 5) |
| `--stall S` | restart when nothing arrives for S seconds (default 15) |
| `--wait S` | how long to wait for the vehicle's heartbeat (default 10) |
| `--sim-ftp MODE` | the simulator's FTP server: `ok`, `silent`, `busy`, `unsupported`, `corrupt`, `incomplete`… (default `ok`) |
| `--sim-loss PCT` | the share of the simulator's FTP packets it drops (default 0) |

Example output, the simulator with FTP that never answers:

```
[    0.1s] vehicle 1/1: QUADROTOR, ARDUPILOTMEGA; FTP capability: yes
[    0.1s] run 1/1, attempt 1/5: downloading the parameters (method auto)
[    4.6s] receiving the list (PARAM_REQUEST_LIST)
[    4.7s]   list [########################] 100%  12 of 12 parameters  4.51 s
[    4.7s] method: the list (PARAM_REQUEST_LIST); FTP not used: timeout
[    4.7s] TIMEOUT after 4.61 s: FTP timed out (no answer, or no session free); the list was used instead
[    4.7s] restarting the download
```
