# Blocage automatique des attaques sur SSH (la console web Hostinger 169.254.x.x est exclue)
apt-get install -y -q fail2ban >/dev/null 2>&1
printf '[DEFAULT]\nignoreip = 127.0.0.1/8 ::1 169.254.0.0/16\nbantime = 1h\nfindtime = 10m\nmaxretry = 6\n[sshd]\nenabled = true\n' > /etc/fail2ban/jail.local
systemctl enable --now fail2ban >/dev/null 2>&1; systemctl restart fail2ban; sleep 3
echo "fail2ban $(systemctl is-active fail2ban)"
