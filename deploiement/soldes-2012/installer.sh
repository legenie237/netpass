# 20/12 : remise à zéro des soldes des distributeurs + retraits le vendredi seulement
# Usage : bash installer.sh <vendeurs|tous>   (après git pull dans /tmp/nprepo)
set -e
P=${1:?vendeurs ou tous}
R=/tmp/nprepo
A=/opt/netpass/app
cd $A
[ "$(md5sum server.ts | cut -c1-8)" = "fe78b780" ] || { echo "CODE EN LIGNE DIFFERENT : rien change"; exit 1; }
S=/root/netpass-avant-soldes-2012; mkdir -p $S
cp server.ts src/v2/Argent.tsx $S/
systemctl stop netpass; sleep 2
node -e "const {DatabaseSync}=require('node:sqlite');new DatabaseSync('.data/netpass.db').exec(\"VACUUM INTO '$S/netpass.db'\")" 2>/dev/null
chmod 600 $S/netpass.db; echo "sauvegarde base OK $(du -h $S/netpass.db | cut -f1)"
echo "avant :"; node $R/deploiement/soldes-2012/liste.mjs .data/netpass.db 2>/dev/null | tail -1
runuser -u netpass -- node $R/deploiement/soldes-2012/remise-zero.mjs .data/netpass.db $P 2>/dev/null
cp $R/server.ts server.ts; cp $R/src/v2/Argent.tsx src/v2/Argent.tsx
chown netpass:netpass server.ts src/v2/Argent.tsx
runuser -u netpass -- npx vite build > /tmp/npbuild.log 2>&1 || echo "BUILD RATE (front inchangé)"
systemctl start netpass; sleep 12
echo "soldes OK $(systemctl is-active netpass) $(md5sum server.ts | cut -c1-8)"
curl -s -o /dev/null -w "page %{http_code}\n" https://netpass01.com/
echo "apres :"; node $R/deploiement/soldes-2012/liste.mjs .data/netpass.db 2>/dev/null | tail -1
echo "erreurs $(journalctl -u netpass --since '-1min' | grep -ci error)"
