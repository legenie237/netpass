# Mise à jour Netpass du 25/12 : les distributeurs de l'admin fixent de nouveau les prix de leurs revendeurs et retirent leurs nouveaux gains.
set -e
R=$(cd "$(dirname "$0")/../.." && pwd)
A=/opt/netpass/app
cd $A
F="server.ts src/types.ts src/v2/Accueil.tsx src/v2/Argent.tsx src/v2/Compte.tsx src/v2/Outils.tsx src/v2/PrixReseau.tsx src/v2/Reseau.tsx src/v2/Shell.tsx"
[ "$(md5sum $F | cut -c1-8 | tr '\n' ' ')" = "79974a39 6c460d75 4fcc3cef d5fba724 e078dd87 562d2f5e d17115cc d659ba11 4468810e " ] || { echo "CODE EN LIGNE DIFFERENT : rien change"; md5sum $F; exit 1; }
S=/root/netpass-avant-distributeurs-2512
[ ! -e $S ] || mv $S $S-$(date +%H%M%S)
mkdir -p $S; chmod 700 $S
chown -R netpass:netpass dist
tar -czf $S/app.tgz --exclude=node_modules --exclude=.data -C /opt/netpass app
node --no-warnings -e "const {DatabaseSync}=require('node:sqlite');new DatabaseSync('.data/netpass.db').exec(\"VACUUM INTO '$S/netpass.db'\")"
chmod 600 $S/netpass.db
echo "sauvegarde OK $(du -sh $S | cut -f1)"
for f in $F; do cp $R/$f $f; chown netpass:netpass $f; done
runuser -u netpass -- npx vite build > /tmp/npbuild.log 2>&1 || { echo "BUILD RATE, retour"; tar -xzf $S/app.tgz -C /opt/netpass; exit 1; }
systemctl restart netpass; sleep 12
echo "distributeurs OK $(systemctl is-active netpass) $(md5sum server.ts | cut -c1-8)"
curl -s -o /dev/null -w "page %{http_code}\n" https://netpass01.com/
echo "erreurs $(journalctl -u netpass --since '-1min' | grep -ci error)"
node --no-warnings -e "const {DatabaseSync}=require('node:sqlite');const r=new DatabaseSync('.data/netpass.db',{readOnly:true}).prepare(\"select json from entites where collection='resellers'\").all().map(x=>JSON.parse(x.json)).filter(x=>!x.owner);const n=o=>Object.keys(o||{}).length;console.log('distributeurs',r.filter(x=>x.promoted).length,'; leurs revendeurs',r.filter(x=>x.parent).length,'dont avec un prix deja fixe',r.filter(x=>x.parent&&(n(x.base_prices)||n(x.specific_prices))).length)"
echo "=== FIN ==="
