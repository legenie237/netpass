# Mise à jour Netpass du 20/12 : fin des sous-distributeurs, sécurité, règle anti-publicité,
# + remise des mises à jour effacées le 17/12. À lancer après le clone dans /tmp/nprepo.
set -e
R=/tmp/nprepo
A=/opt/netpass/app
cd $A
# Le serveur doit être exactement sur 9d21784 (src + server) avant
[ "$(find src server -type f | sort | xargs md5sum | md5sum | cut -c1-12)" = "f13b3563fda4" ] || { echo "CODE EN LIGNE DIFFERENT : rien change"; exit 1; }
S=/root/netpass-avant-maj-2012; mkdir -p $S
tar -czf $S/app.tgz --exclude=node_modules --exclude=.data -C /opt/netpass app
node -e "const {DatabaseSync}=require('node:sqlite');new DatabaseSync('.data/netpass.db').exec(\"VACUUM INTO '$S/netpass.db'\")" 2>/dev/null
cp .env $S/env; chmod 600 $S/env $S/netpass.db
echo "sauvegarde OK $(du -sh $S | cut -f1)"
cp -r $R/src/. src/
cp $R/server.ts server.ts
chown -R netpass:netpass src server.ts
runuser -u netpass -- npx vite build > /tmp/npbuild.log 2>&1 || { echo "BUILD RATE, retour"; tar -xzf $S/app.tgz -C /opt/netpass; exit 1; }
[ "$(stat -c %U .env)" = netpass ] && chmod 600 .env
[ "$(stat -c %U .data)" = netpass ] && chmod 700 .data
systemctl restart netpass; sleep 12
echo "maj-2012 OK $(systemctl is-active netpass) $(md5sum server.ts | cut -c1-8)"
curl -s -o /dev/null -w "page %{http_code}\n" https://netpass01.com/
curl -s -o /dev/null -w "origine-site %{http_code} (attendu 400)\n" -H 'Origin: https://netpass01.com' -H 'Content-Type: application/json' -d '{}' https://netpass01.com/api/v1/portal/login
ss -ltnp | grep ':3000 ' | awk '{print "ecoute", $4}'
journalctl -u netpass --since "-1min" | grep -E "\[reseau\]|listening" | cut -c1-220
echo "erreurs $(journalctl -u netpass --since '-1min' | grep -ci error)"
