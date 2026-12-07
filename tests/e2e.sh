#!/bin/bash
# Test de bout en bout contre le faux Geny (port 18093) et le serveur local (port 3990)
set -u
B=http://localhost:3990
PW=$(cat /tmp/np-admin-pw)
J='-H Content-Type:application/json'
login() { rm -f /tmp/c-$1; curl -s -c /tmp/c-$1 $J -d "{\"login\":\"$1\",\"password\":\"$2\"}" $B/api/v1/portal/login | head -c 300; echo; }
as() { local who=$1; shift; curl -s -b /tmp/c-$who -c /tmp/c-$who $J "$@"; }
KEY="gk_test_$(printf 'a%.0s' {1..36})AAAA"
echo "== admin"; login admin "$PW"
echo "== créer vendeur paul"; PPW=$(as admin -X POST -d '{"login":"paul","name":"Paul","phone":"677000001"}' $B/api/v1/portal/admin/vendors | jq -r .generated_password); echo "mdp reçu: ${#PPW} caractères"; echo "$PPW" > /tmp/np-paul-pw
echo "== paul se connecte, met sa clé"; login paul "$PPW"
as paul -X PUT -d "{\"api_key\":\"$KEY\",\"password\":\"$PPW\"}" $B/api/v1/vendor/api-key | head -c 200; echo
echo "== catalogue"; as paul $B/api/v1/vendor/commission | head -c 600; echo
echo "== commission 100 F"; as paul -X PUT -d '{"default":100}' $B/api/v1/vendor/commission; echo
echo "== créer distributeur sans identifiant"; as paul -X POST -d '{"name":"Awa Ngo-Ébé","phone":"677000002","password":"awaawa12","promoted":true}' $B/api/v1/vendor/resellers | head -c 160; echo
echo "== créer revendeur simple zoe"; as paul -X POST -d '{"name":"Zoé","password":"zoezoe12"}' $B/api/v1/vendor/resellers | head -c 160; echo
echo "== même nom une 2e fois"; as paul -X POST -d '{"name":"Zoé","password":"zoezoe12"}' $B/api/v1/vendor/resellers | grep -o '"login":"[^"]*"' | head -1
AWA=awa.ngo-ebe
login $AWA awaawa12 >/dev/null; login zoe zoezoe12 >/dev/null
echo "== awa crée tim (revendeur du distributeur)"; as $AWA -X POST -d '{"name":"Tim","password":"timtim12"}' $B/api/v1/reseller/resellers | grep -o '"login":"[^"]*"' | head -1
login tim timtim12 >/dev/null
PLAN=$(as paul $B/api/v1/vendor/commission | jq -r '.catalog[0].id'); echo "forfait $PLAN"; as paul $B/api/v1/vendor/commission | jq -c '.catalog[0]'
sell() { as $1 -X POST -d "{\"plan_id\":\"$PLAN\",\"mode\":\"direct\",\"customer\":{\"phone\":\"$2\",\"operator\":\"mtn\"}}" $B/api/shop/orders | jq -c '{status:(.status // .order.status), ref:(.order_ref // .order.order_ref), price:(.customer_price // .order.customer_price), err:.error}'; }
phones() { as $1 -X POST -d "{\"mtn\":\"$2\"}" $B/api/v1/portal/phones | jq -c '.ok // .error'; }
phones zoe 677000011; phones $AWA 677000013; phones tim 677000014
echo "== ventes"; echo -n "paul: "; sell paul 677112233; echo -n "zoe: "; sell zoe 677000011; echo -n "awa: "; sell $AWA 677000013; echo -n "tim: "; sell tim 677000014
sleep 1
echo "== carnet (parts) des ventes"
as admin -X POST $B/api/v1/portal/admin/orders/reconcile >/dev/null
node -e '
const {DatabaseSync}=require("node:sqlite");const d=new DatabaseSync(".data/netpass.db");
for(const r of d.prepare("select json from entites where collection=?").all("orders")){const o=JSON.parse(r.json);console.log(o.reseller_login.padEnd(12),o.status.padEnd(10),String(o.customer_price).padEnd(6),JSON.stringify((o.parts||[]).map(p=>p.role+":"+(p.qui||"-")+"="+p.montant)))}' 2>/dev/null
echo "== gains d'awa (ancien calcul)"; as $AWA $B/api/v1/account/earnings | jq -c '{earned:(.earned // .totals.earned), available:(.available // .totals.available)}'
REF=$(as tim $B/api/v1/codes | jq -r '.orders[0].order_ref'); echo "== appareils sur le code de tim ($REF)"
as tim -X POST -d "{\"order_ref\":\"$REF\"}" $B/api/v1/codes/devices | jq -c '{available,en_ligne,limite,n:(.liste|length)}'
echo "== zoe ne peut pas voir les appareils du code de tim"; as zoe -X POST -d "{\"order_ref\":\"$REF\"}" $B/api/v1/codes/devices | jq -c .
echo "== awa voit le code de tim"; as $AWA -X POST -d "{\"order_ref\":\"$REF\"}" $B/api/v1/codes/devices | jq -c '{available,en_ligne}'
echo "== distributeur ne peut pas régler la commission"; as $AWA $B/api/v1/vendor/commission | jq -c .
