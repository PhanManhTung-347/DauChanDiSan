#!/usr/bin/env bash
set -euo pipefail
export SQLCMDPASSWORD="${MSSQL_SA_PASSWORD:?}"
cmd=(/opt/mssql-tools18/bin/sqlcmd -S db -U sa -C -b -I -l 15)
script=/scripts/DauChanDiSan.sql
# Fail closed: only the default non-reset installer is allowed here.
if [[ $(grep -ciE '^[[:space:]]*DECLARE @ResetDatabase bit = 0;[[:space:]]*$' "$script") != 1 ]] || grep -qiE '(SET|SELECT)[[:space:]]+@ResetDatabase[[:space:]]*=' "$script"; then
    echo 'Refusing an unrecognized/reset installer.' >&2
    exit 1
fi
if [[ ! ${DB_APP_PASSWORD:?} =~ ^[A-Za-z0-9_!.-]{20,100}$ ]]; then
    echo 'Invalid DB_APP_PASSWORD format' >&2
    exit 1
fi
# Do not emit seed rows or credentials to persistent container logs.
"${cmd[@]}" -r 1 -f 65001 -i "$script" >/dev/null
"${cmd[@]}" <<'SQL'
IF NOT EXISTS(SELECT 1 FROM DauChanDiSan.dbo.PhienBanCSDL WHERE PhienBan='1.6.0')
    THROW 51000, 'Upgrade to 1.6.0 failed', 1;
IF SUSER_ID('dcds_api') IS NULL
    CREATE LOGIN dcds_api WITH PASSWORD='$(DB_APP_PASSWORD)', CHECK_POLICY=ON;
GO
USE DauChanDiSan;
IF USER_ID('dcds_api') IS NULL CREATE USER dcds_api FOR LOGIN dcds_api;
IF IS_ROLEMEMBER('db_datareader','dcds_api')=0 ALTER ROLE db_datareader ADD MEMBER dcds_api;
IF IS_ROLEMEMBER('db_datawriter','dcds_api')=0 ALTER ROLE db_datawriter ADD MEMBER dcds_api;
GRANT EXECUTE ON SCHEMA::dbo TO dcds_api;
GO
SQL
SQLCMDPASSWORD="$DB_APP_PASSWORD" /opt/mssql-tools18/bin/sqlcmd -S db -C -b -U dcds_api -d DauChanDiSan -Q "SELECT PhienBan FROM dbo.PhienBanCSDL WHERE PhienBan='1.6.0'"
