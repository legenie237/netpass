# Mise à jour Netpass du 21/12 : les distributeurs de l'admin peuvent de nouveau avoir des sous-distributeurs
# (15 sous-distributeurs + 20 revendeurs ; un sous-distributeur = 10 revendeurs). Rien ne change chez les vendeurs.
# À lancer après le clone dans /tmp/nprepo.
set -e
R=/tmp/nprepo
A=/opt/netpass/app
cd $A
# Seuls 4 fichiers changent ; ils doivent être exactement ceux du 20/12 (les fichiers iPhone ne sont pas touchés)
F="server.ts src/networkLimits.ts src/v2/CompteGeny.tsx src/v2/Reseau.tsx"
[ "$(md5sum $F | cut -c1-8 | tr '\n' ' ')" = "fe78b780 1e9359cf 63c0d442 1d962ec1 " ] || { echo "CODE EN LIGNE DIFFERENT : rien change"; md5sum $F; exit 1; }
S=/root/netpass-avant-sous-distrib-2112; mkdir -p $S
tar -czf $S/app.tgz --exclude=node_modules --exclude=.data -C /opt/netpass app
node -e "const {DatabaseSync}=require('node:sqlite');new DatabaseSync('.data/netpass.db').exec(\"VACUUM INTO '$S/netpass.db'\")" 2>/dev/null
chmod 600 $S/netpass.db
echo "sauvegarde OK $(du -sh $S | cut -f1)"
for f in $F; do cp $R/$f $f; chown netpass:netpass $f; done
runuser -u netpass -- npx vite build > /tmp/npbuild.log 2>&1 || { echo "BUILD RATE, retour"; tar -xzf $S/app.tgz -C /opt/netpass; exit 1; }
systemctl stop netpass
cp $R/deploiement/sous-distrib-admin-2112/limites.mjs /tmp/np-limites.mjs; chmod 644 /tmp/np-limites.mjs
runuser -u netpass -- node /tmp/np-limites.mjs 2>&1 | grep -v -i experimental
systemctl start netpass; sleep 12
echo "sous-distrib OK $(systemctl is-active netpass) $(md5sum server.ts | cut -c1-8)"
curl -s -o /dev/null -w "page %{http_code}\n" https://netpass01.com/
journalctl -u netpass --since "-1min" | grep -E "\[reseau\]|listening" | cut -c1-220
echo "erreurs $(journalctl -u netpass --since '-1min' | grep -ci error)"
