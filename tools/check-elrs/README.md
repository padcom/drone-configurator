# check-elrs

Checks an ArduPilot flight controller's settings for an ExpressLRS receiver in MAVLink mode, and for downloading the
parameters over MAVLink FTP. It reads only the parameters it needs, one by one by name, so it works over USB and over the
ExpressLRS link itself.

| Check | Wants | Why |
|---|---|---|
| FTP capability (`AUTOPILOT_VERSION`) | set | the vehicle has an FTP server |
| `BRD_OPTIONS` bit 1 | clear | "Disable MAVftp" |
| `SERIALx_PROTOCOL` of the receiver's port | 2 (MAVLink2) | ExpressLRS; 23 (RCIN) is the CRSF setup |
| `SERIALx_BAUD` | 460 | ExpressLRS talks MAVLink at 460800 |
| `SERIALx_OPTIONS` | 0 | a bit left from an RCIN setup would break the UART |
| `RSSI_TYPE` | 5 | ExpressLRS reports RSSI as a telemetry radio |
| that port's stream rates (`SRn_*` or `MAVn_*`) | 1, but `RAW_CTRL`, `PARAMS`, `ADSB` 0 | ExpressLRS; more costs link bandwidth that FTP needs |
| `MAV_GCS_SYSID` (`SYSID_MYGCS`) | 255 | the receiver's Source SysID |
| the vehicle's system id | 1 | the receiver's Target SysID |

The receiver's port is the one that is MAVLink2 at 460, else the one on RCIN, else the only MAVLink port; `--port N` names
it. The stream rates are those of the port's MAVLink channel (the MAVLink ports numbered in SERIAL order, USB first).

With `--download` (the default on USB) it then downloads all the parameters by FTP, as the app does, and times it.

It ends with what to check on the ExpressLRS side, which the flight controller can't tell (link mode, packet rate, backpack
telemetry), and a list of the parameters to change. The settings come from
[ExpressLRS's MAVLink guide](https://www.expresslrs.org/software/mavlink/). The exit code is 1 when a check fails.

```sh
cd tools/check-elrs
pikoc build
./main                    # the flight controller on USB
./main --udp 14550        # over the ExpressLRS backpack's Wi-Fi
./main --sim              # a simulated flight controller with the receiver still on RCIN
```

From the repo root: `pnpm check-elrs <arguments>`.
