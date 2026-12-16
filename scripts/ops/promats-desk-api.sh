#!/usr/bin/env bash
set -Eeuo pipefail

# Credentials stay on vps-paspas. Quote every argument for the remote shell.
printf -v desk_command '%q ' /root/bin/promats-desk-api "$@"
exec ssh vps-paspas "$desk_command"
