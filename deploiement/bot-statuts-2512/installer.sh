# Mise à jour Netpass du 25/12 : le bot accuse réception des statuts WhatsApp (fin des coupures). server.ts seul.
# « installer.sh verifier » compare seulement, sans rien changer.
set -e
R=$(cd "$(dirname "$0")/../.." && pwd)
P=$R/deploiement/bot-statuts-2512
cd /opt/netpass/app
md5sum -c --quiet $P/avant.md5 || { echo "CODE EN LIGNE DIFFERENT : rien change"; exit 1; }
echo "code en ligne conforme"
[ "$1" != verifier ] || exit 0
S=/root/netpass-avant-bot-statuts-2512
[ ! -e $S ] || mv $S $S-$(date +%H%M%S)
mkdir -p $S; chmod 700 $S
tar -czf $S/code.tgz server.ts
echo "sauvegarde OK"
retour() { echo "$1, retour"; bash $P/retour-arriere.sh; exit 1; }
while read -r _ f; do cp $R/$f $f; chown netpass:netpass $f; done < $P/apres.md5
md5sum -c --quiet $P/apres.md5 || retour "COPIE RATEE"
systemctl restart netpass; sleep 12
C=$(curl -s -o /dev/null -w "%{http_code}" https://netpass01.com/)
[ "$(systemctl is-active netpass)" = active ] && [ "$C" = 200 ] || retour "PROBLEME (page $C)"
echo "bot-statuts OK active page $C $(md5sum server.ts | cut -c1-8)"
echo "erreurs $(journalctl -u netpass --since '-1min' | grep -ci error)"
echo "=== FIN ==="
