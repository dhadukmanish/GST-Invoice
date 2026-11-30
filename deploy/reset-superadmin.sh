#!/usr/bin/env bash
# Reset the super admin password (when it is forgotten). Run ON THE SERVER:
#   cd /opt/gst-invoice && bash deploy/reset-superadmin.sh            → random new password
#   cd /opt/gst-invoice && bash deploy/reset-superadmin.sh MyNewPass  → that password
# Signs out the super admin everywhere. Client logins are not touched.
set -euo pipefail
cd "$(dirname "$0")/.."
DC="docker compose -f docker-compose.prod.yml"

NEWPASS=${1:-Su-$(openssl rand -base64 12 | tr -d '/+=\n' | cut -c1-12)}
if [ ${#NEWPASS} -lt 6 ]; then echo "Password must be at least 6 characters"; exit 1; fi

HASH=$($DC exec -T api node -e "process.stdout.write(require('bcryptjs').hashSync(process.argv[1], 10))" "$NEWPASS")
if [ -z "$HASH" ]; then echo "Could not create password hash — is the api container running?"; exit 1; fi

ROWS=$(echo "UPDATE users SET password_hash = :'h', token_version = token_version + 1, is_active = true WHERE role = 'superadmin' RETURNING username;" \
  | $DC exec -T db psql -U gst -d gst -At -v h="$HASH")
if [ -z "$ROWS" ]; then echo "No super admin user found."; exit 1; fi

echo "--------------------------------------------------"
echo " Super admin password reset"
echo " Username: $ROWS"
echo " Password: $NEWPASS"
echo " Login at https://gst.pratishthabridal.in and change it (user menu → Change password)."
echo "--------------------------------------------------"
