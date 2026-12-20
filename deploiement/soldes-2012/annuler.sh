# 20/12 : annule les demandes de retrait en attente des distributeurs (soldes gardés à zéro). Code du site inchangé.
set -e
R=/tmp/nprepo
A=/opt/netpass/app
cd $A
[ "$(md5sum server.ts | cut -c1-8)" = "fe78b780" ] || { echo "CODE EN LIGNE DIFFERENT : rien change"; exit 1; }
S=/root/netpass-avant-annulation-2012; mkdir -p $S
systemctl stop netpass; sleep 2
node -e "const {DatabaseSync}=require('node:sqlite');new DatabaseSync('.data/netpass.db').exec(\"VACUUM INTO '$S/netpass.db'\")" 2>/dev/null
chmod 600 $S/netpass.db; echo "sauvegarde base OK $(du -h $S/netpass.db | cut -f1)"
echo "avant :"; node $R/deploiement/soldes-2012/liste.mjs .data/netpass.db 2>/dev/null | tail -1
runuser -u netpass -- node $R/deploiement/soldes-2012/annule-demandes.mjs .data/netpass.db 2>/dev/null
systemctl start netpass; sleep 12
echo "annuler OK $(systemctl is-active netpass) $(md5sum server.ts | cut -c1-8)"
curl -s -o /dev/null -w "page %{http_code}\n" https://netpass01.com/
echo "apres :"; node $R/deploiement/soldes-2012/liste.mjs .data/netpass.db 2>/dev/null | tail -1
echo "erreurs $(journalctl -u netpass --since '-1min' | grep -ci error)"
