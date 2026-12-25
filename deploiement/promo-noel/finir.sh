# Fin de la promo de Noël : remet les prix d'avant (coupure d'environ 15 s). Un prix changé à la main entre-temps n'est pas touché.
set -e
D=$(cd "$(dirname "$0")" && pwd)
S=/root/netpass-promo-noel
cd /opt/netpass/app
[ -e $S/lancee ] || { echo "PROMO PAS LANCEE : rien change"; exit 1; }
[ ! -e $S/finie ] || { echo "DEJA FINIE : rien change"; exit 1; }
trap 'chown netpass:netpass .data/netpass.db*; systemctl start netpass' EXIT
systemctl stop netpass; sleep 2
node --no-warnings $D/promo.mjs finir $S/etat.json
touch $S/finie
systemctl start netpass; sleep 12
echo "service $(systemctl is-active netpass)"
curl -s -o /dev/null -w "page %{http_code}\n" https://netpass01.com/
echo "=== FIN ==="
