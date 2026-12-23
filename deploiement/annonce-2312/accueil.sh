# Écran seulement (pas de redémarrage) : l'accueil n'affiche que les annonces depuis le 23/12
set -e
cd /opt/netpass/app
cp /tmp/nprepo/src/v2/AnnoncesRecues.tsx src/v2/AnnoncesRecues.tsx
chown netpass:netpass src/v2/AnnoncesRecues.tsx
runuser -u netpass -- npx vite build > /tmp/npbuild.log 2>&1 || { echo "BUILD RATE"; tail -5 /tmp/npbuild.log; exit 1; }
curl -s -o /dev/null -w "accueil OK page %{http_code}\n" https://netpass01.com/
