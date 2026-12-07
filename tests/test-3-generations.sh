set -u
B=http://localhost:3995
PW=$(cat /tmp/np-admin-pw)
J='-H Content-Type:application/json'
login() { rm -f /tmp/c3-$1; curl -s -c /tmp/c3-$1 $J -d "{\"login\":\"$1\",\"password\":\"$2\"}" $B/api/v1/portal/login | head -c 120; echo; }
as() { local who=$1; shift; curl -s -b /tmp/c3-$who -c /tmp/c3-$who $J "$@"; }
KEY="gk_test_$(printf 'a%.0s' {1..36})AAAA"
login admin "$PW"
PPW=$(as admin -X POST -d '{"login":"paul","name":"Paul","phone":"677000001"}' $B/api/v1/portal/admin/vendors | jq -r .generated_password)
login paul "$PPW"
as paul -X PUT -d "{\"api_key\":\"$KEY\",\"password\":\"$PPW\"}" $B/api/v1/vendor/api-key >/dev/null
as paul -X PUT -d '{"default":100}' $B/api/v1/vendor/commission >/dev/null
PLAN=$(as paul $B/api/v1/vendor/commission | jq -r '.catalog[0].id'); as paul $B/api/v1/vendor/commission | jq -c '.catalog[0]'
as paul -X POST -d '{"name":"Awa","password":"awaawa12","promoted":true}' $B/api/v1/vendor/resellers | jq -c '.reseller.login'
as paul -X POST -d '{"name":"Zoe","password":"zoezoe12"}' $B/api/v1/vendor/resellers | jq -c '.reseller.login'
login awa awaawa12; login zoe zoezoe12
echo "== awa crée un sous-distributeur bob"; as awa -X POST -d '{"name":"Bob","password":"bobbob12","promoted":true}' $B/api/v1/reseller/resellers | jq -c '[.reseller.login,.reseller.promoted]'
echo "== awa crée un simple sam"; as awa -X POST -d '{"name":"Sam","password":"samsam12"}' $B/api/v1/reseller/resellers | jq -c '.reseller.login'
login bob bobbob12; login sam samsam12
echo "== bob me"; as bob $B/api/v1/portal/me | jq -c '{promoted,level}'
echo "== bob crée tim (3e gen)"; as bob -X POST -d '{"name":"Tim","password":"timtim12"}' $B/api/v1/reseller/resellers | jq -c '.reseller.login'
echo "== bob essaie de créer un distributeur (refusé -> simple)"; as bob -X POST -d '{"name":"Ugo","password":"ugougo12","promoted":true}' $B/api/v1/reseller/resellers | jq -c '[.reseller.login,.reseller.promoted]'
login tim timtim12
echo "== prix d'awa pour bob (avant)"; as awa $B/api/v1/reseller/resellers/bob/prices | jq -c ".plans[] | select(.id==\"$PLAN\")"
F=$(as awa $B/api/v1/reseller/resellers/bob/prices | jq -r ".plans[] | select(.id==\"$PLAN\") | .my_cost")
echo "awa coût $F ; bob paiera $((F+100))"
as awa -X PUT -d "{\"base_prices\":{\"$PLAN\":$((F+100))}}" $B/api/v1/reseller/resellers/bob | jq -c .ok
echo "== bob fixe tim à +50"; as bob -X PUT -d "{\"base_prices\":{\"$PLAN\":$((F+150))}}" $B/api/v1/reseller/resellers/tim | jq -c '.ok // .error'
as bob $B/api/v1/reseller/resellers/tim/prices | jq -c ".plans[] | select(.id==\"$PLAN\")"
echo "== bob essaie un prix sous son coût"; as bob -X PUT -d "{\"base_prices\":{\"$PLAN\":$((F+50))}}" $B/api/v1/reseller/resellers/tim | jq -c '.ok // .error'
echo "== paul prix perso pour zoe"; as paul $B/api/v1/vendor/resellers/zoe/prices | jq -c ".plans[] | select(.id==\"$PLAN\")"
as paul -X PUT -d "{\"base_prices\":{\"$PLAN\":$((F+400))}}" $B/api/v1/vendor/resellers/zoe | jq -c .ok
as paul $B/api/v1/vendor/resellers/zoe/prices | jq -c ".plans[] | select(.id==\"$PLAN\") | {general,price,custom,my_gain}"
sell() { as $1 -X POST -d "{\"plan_id\":\"$PLAN\",\"mode\":\"direct\",\"customer\":{\"phone\":\"$2\",\"operator\":\"mtn\"}}" $B/api/shop/orders | jq -c '{price:(.customer_price // .order.customer_price), err:.error}'; }
phones() { as $1 -X POST -d "{\"mtn\":\"$2\"}" $B/api/v1/portal/phones >/dev/null; }
phones zoe 677000011; phones awa 677000013; phones tim 677000014; phones bob 677000016; phones sam 677000017
echo -n "paul: "; sell paul 677112233; for w in "zoe 677000011" "awa 677000013" "sam 677000017" "bob 677000016" "tim 677000014"; do set -- $w; echo -n "$1 vend: "; sell $1 $2; done
sleep 2; as admin -X POST $B/api/v1/portal/admin/orders/reconcile >/dev/null; sleep 1
cd /tmp/np3g && node -e '
const {DatabaseSync}=require("node:sqlite");const d=new DatabaseSync(".data/netpass.db");
for(const r of d.prepare("select json from entites where collection=?").all("orders")){const o=JSON.parse(r.json);console.log(o.reseller_login.padEnd(6),o.status.padEnd(10),String(o.customer_price).padEnd(6),"gros",o.wholesale_price,"rs",o.reseller_share||0,"up",o.upline||"-",o.upline_share||0,"up2",o.upline2||"-",o.upline2_share||0,JSON.stringify((o.parts||[]).map(p=>p.role+":"+(p.qui||"-")+"="+p.montant)))}'
echo "== gains awa"; as awa $B/api/v1/account/earnings | jq -c '{earned,available}'
echo "== gains bob"; as bob $B/api/v1/account/earnings | jq -c '{earned,available}'
echo "== paul: gains réseau"; as paul "$B/api/v1/vendor/network-gains?days=0" | jq -c '{total,direct,d:[.distributors[]|{name,own,total,res:[.resellers[]|{name,promoted,my_gain,dist_gain,sales,sub:[.resellers[]|{name,my_gain,mid_gain}]}]}]}'
echo "== awa voit les ventes de tim ?"; as awa $B/api/v1/codes | jq -c '[.orders[]|.reseller_login]'
echo "== paul ne peut pas voir prix de bob directement"; as paul $B/api/v1/vendor/resellers/bob/prices | jq -c .
echo "== bloquer awa coupe tim"; as paul -X PUT -d '{"enabled":false}' $B/api/v1/vendor/resellers/awa | jq -c .ok; as tim $B/api/v1/portal/me | head -c 150; echo
as paul -X PUT -d '{"enabled":true}' $B/api/v1/vendor/resellers/awa >/dev/null
