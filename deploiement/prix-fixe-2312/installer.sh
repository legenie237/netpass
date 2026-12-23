# Mise à jour Netpass du 23/12 : prix fixes pour tous les distributeurs, sous-distributeurs et revendeurs,
# chez l'admin comme chez les vendeurs ; plus de retraits pour eux (sauf pour vider un ancien solde).
# Les vendeurs gardent leurs propres prix de vente.
# À lancer après le clone dans /tmp/nprepo.
set -e
R=/tmp/nprepo
A=/opt/netpass/app
cd $A
F="server.ts src/components/WhatsAppBotCard.tsx src/types.ts src/v2/Accueil.tsx src/v2/Argent.tsx src/v2/Classement.tsx src/v2/Compte.tsx src/v2/Outils.tsx src/v2/Reseau.tsx src/v2/Shell.tsx"
N="src/prixReseau.ts src/v2/PrixReseau.tsx"
# Les fichiers remplacés doivent être exactement ceux du 21/12 (les fichiers iPhone ne sont pas touchés)
[ "$(md5sum $F | cut -c1-8 | tr '\n' ' ')" = "4fceb7d2 61060a10 baaa719a 5c4a9a23 ca97eaf4 d8deb948 ab9aad0a b1a3eaa6 f0c11cb7 8d9c2e5e " ] || { echo "CODE EN LIGNE DIFFERENT : rien change"; md5sum $F; exit 1; }
S=/root/netpass-avant-prix-fixe-2312
[ ! -e $S ] || mv $S $S-$(date +%H%M%S)
mkdir -p $S
chown -R netpass:netpass dist
tar -czf $S/app.tgz --exclude=node_modules --exclude=.data -C /opt/netpass app
node -e "const {DatabaseSync}=require('node:sqlite');new DatabaseSync('.data/netpass.db').exec(\"VACUUM INTO '$S/netpass.db'\")" 2>/dev/null
chmod 600 $S/netpass.db
echo "sauvegarde OK $(du -sh $S | cut -f1)"
for f in $F $N; do cp $R/$f $f; chown netpass:netpass $f; done
runuser -u netpass -- npx vite build > /tmp/npbuild.log 2>&1 || { echo "BUILD RATE, retour"; rm -f $N; tar -xzf $S/app.tgz -C /opt/netpass; exit 1; }
systemctl restart netpass; sleep 12
echo "prix-fixe OK $(systemctl is-active netpass) $(md5sum server.ts | cut -c1-8)"
curl -s -o /dev/null -w "page %{http_code}\n" https://netpass01.com/
echo "erreurs $(journalctl -u netpass --since '-1min' | grep -ci error)"
cp $R/deploiement/prix-fixe-2312/verifier.mjs /tmp/np-verifier.mjs; chmod 644 /tmp/np-verifier.mjs
runuser -u netpass -- npx tsx /tmp/np-verifier.mjs 2>&1 | grep -v -i -E "experimental|trace-warnings"
