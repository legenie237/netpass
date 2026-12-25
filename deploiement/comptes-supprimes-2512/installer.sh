# Mise à jour Netpass du 25/12 : les comptes supprimés ne sont plus comptés dans « Encore dû à mes distributeurs ». server.ts seul.
set -e
R=$(cd "$(dirname "$0")/../.." && pwd)
D=$R/deploiement/comptes-supprimes-2512
cd /opt/netpass/app
[ "$(md5sum server.ts | cut -c1-8)" = "82960c74" ] || { echo "CODE EN LIGNE DIFFERENT : rien change"; md5sum server.ts; exit 1; }
S=/root/netpass-avant-comptes-supprimes-2512
[ ! -e $S ] || mv $S $S-$(date +%H%M%S)
mkdir -p $S; chmod 700 $S
cp -p server.ts $S/server.ts
echo "sauvegarde OK"
cp $R/server.ts server.ts; chown netpass:netpass server.ts
systemctl restart netpass; sleep 12
C=$(curl -s -o /dev/null -w "%{http_code}" https://netpass01.com/)
if [ "$(systemctl is-active netpass)" != active ] || [ "$C" != 200 ]; then
  cp -p $S/server.ts server.ts; systemctl restart netpass; echo "PROBLEME (page $C) : ancien code remis"; exit 1
fi
echo "comptes-supprimes OK active page $C $(md5sum server.ts | cut -c1-8)"
curl -s -o /dev/null -w "route %{http_code}\n" https://netpass01.com/api/v1/vendor/mon-argent
echo "erreurs $(journalctl -u netpass --since '-1min' | grep -ci error)"
echo "=== FIN ==="
