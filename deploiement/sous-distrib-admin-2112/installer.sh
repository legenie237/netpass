# Mise à jour Netpass du 21/12 : les distributeurs de l'admin peuvent de nouveau avoir des sous-distributeurs
# (15 sous-distributeurs + 20 revendeurs ; un sous-distributeur = 10 revendeurs). Rien ne change chez les vendeurs.
# À lancer après le clone dans /tmp/nprepo.
set -e
R=/tmp/nprepo
A=/opt/netpass/app
cd $A
# Le serveur doit être exactement sur la mise à jour du 20/12 (src + server) avant
[ "$(find src server -type f | sort | xargs md5sum | md5sum | cut -c1-12)" = "04bf1c789434" ] || { echo "CODE EN LIGNE DIFFERENT : rien change"; exit 1; }
[ "$(md5sum server.ts | cut -c1-8)" = "fe78b780" ] || { echo "SERVER.TS EN LIGNE DIFFERENT : rien change"; exit 1; }
S=/root/netpass-avant-sous-distrib-2112; mkdir -p $S
tar -czf $S/app.tgz --exclude=node_modules --exclude=.data -C /opt/netpass app
node -e "const {DatabaseSync}=require('node:sqlite');new DatabaseSync('.data/netpass.db').exec(\"VACUUM INTO '$S/netpass.db'\")" 2>/dev/null
chmod 600 $S/netpass.db
echo "sauvegarde OK $(du -sh $S | cut -f1)"
cp -r $R/src/. src/
cp $R/server.ts server.ts
chown -R netpass:netpass src server.ts
runuser -u netpass -- npx vite build > /tmp/npbuild.log 2>&1 || { echo "BUILD RATE, retour"; tar -xzf $S/app.tgz -C /opt/netpass; exit 1; }
systemctl stop netpass
cp $R/deploiement/sous-distrib-admin-2112/limites.mjs /tmp/np-limites.mjs; chmod 644 /tmp/np-limites.mjs
runuser -u netpass -- node /tmp/np-limites.mjs 2>&1 | grep -v -i experimental
systemctl start netpass; sleep 12
echo "sous-distrib OK $(systemctl is-active netpass) $(md5sum server.ts | cut -c1-8)"
curl -s -o /dev/null -w "page %{http_code}\n" https://netpass01.com/
journalctl -u netpass --since "-1min" | grep -E "\[reseau\]|listening" | cut -c1-220
echo "erreurs $(journalctl -u netpass --since '-1min' | grep -ci error)"
