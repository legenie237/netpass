# Retour au code du 21/12 (la base est gardée : aucune vente perdue)
set -e
S=/root/netpass-avant-prix-fixe-2312
cd /opt/netpass/app
rm -f src/prixReseau.ts src/v2/PrixReseau.tsx
tar -xzf $S/app.tgz -C /opt/netpass
systemctl restart netpass; sleep 10
echo "retour OK $(systemctl is-active netpass) $(md5sum server.ts | cut -c1-8)"
