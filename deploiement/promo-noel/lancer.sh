# Promo de Noël : prix du réseau de l'admin, annonce de promo et vœux. Le code du site ne change pas (coupure d'environ 15 s).
set -e
D=$(cd "$(dirname "$0")" && pwd)
S=/root/netpass-promo-noel
cd /opt/netpass/app
[ ! -e $S/lancee ] || { echo "DEJA LANCEE : rien change"; exit 1; }
grep -q prixReseau server.ts && grep -q to_network server.ts || { echo "CODE EN LIGNE DIFFERENT : rien change"; exit 1; }
mkdir -p $S; chmod 700 $S
node --no-warnings --env-file=.env $D/promo.mjs plan $S/etat.json || { echo "ARRET : rien change"; exit 1; }
trap 'chown netpass:netpass .data/netpass.db*; systemctl start netpass' EXIT
systemctl stop netpass; sleep 2
node --no-warnings -e "const {DatabaseSync}=require('node:sqlite');new DatabaseSync('.data/netpass.db').exec(\"VACUUM INTO '$S/netpass-$(date +%s).db'\")"
chmod 600 $S/*.db; echo "sauvegarde OK"
node --no-warnings $D/promo.mjs appliquer $S/etat.json
touch $S/lancee
systemctl start netpass; sleep 12
echo "service $(systemctl is-active netpass)"
curl -s -o /dev/null -w "page %{http_code}\n" https://netpass01.com/
echo "=== FIN ==="
