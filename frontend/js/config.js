// No domínio próprio a API fica em api.ctcifbairece.com.br; no GitHub Pages
// (suxmix.github.io) continua no endereço workers.dev.
const onOwnDomain = /(^|\.)ctcifbairece\.com\.br$/.test(location.hostname);

window.CTC_CONFIG = {
  API_URL: onOwnDomain
    ? "https://api.ctcifbairece.com.br"
    : "https://ctc-api.vitorcosta7499.workers.dev"
};
