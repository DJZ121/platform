module.exports = function(s,config,lang,app,io){
    const processCwd = process.cwd();
    const { setDefaultIfUndefined } = require('./basic/utils.js')(processCwd,config);
    setDefaultIfUndefined(config, 'showPlatformCredit', true);
    setDefaultIfUndefined(config, 'platformCredit', 'DJZ Vision');
    setDefaultIfUndefined(config, 'showLoginCardHeader', true);
    setDefaultIfUndefined(config, 'webFavicon', 'libs/img/icon/yolo-realtime-logo.svg');
    setDefaultIfUndefined(config, 'logoLocationAppleTouchIcon', 'libs/img/icon/yolo-realtime-logo.svg');
    setDefaultIfUndefined(config, 'logoLocation57x57', 'libs/img/icon/yolo-realtime-logo.svg');
    setDefaultIfUndefined(config, 'logoLocation72x72', 'libs/img/icon/yolo-realtime-logo.svg');
    setDefaultIfUndefined(config, 'logoLocation76x76', 'libs/img/icon/yolo-realtime-logo.svg');
    setDefaultIfUndefined(config, 'logoLocation114x114', 'libs/img/icon/yolo-realtime-logo.svg');
    setDefaultIfUndefined(config, 'logoLocation120x120', 'libs/img/icon/yolo-realtime-logo.svg');
    setDefaultIfUndefined(config, 'logoLocation144x144', 'libs/img/icon/yolo-realtime-logo.svg');
    setDefaultIfUndefined(config, 'logoLocation152x152', 'libs/img/icon/yolo-realtime-logo.svg');
    setDefaultIfUndefined(config, 'logoLocation196x196', 'libs/img/icon/yolo-realtime-logo.svg');
    setDefaultIfUndefined(config, 'logoLocation76x76Link', '/');
    setDefaultIfUndefined(config, 'logoLocation76x76Style', 'border-radius:16px; filter: drop-shadow(0 0 8px rgba(34,197,94,0.35));');
    setDefaultIfUndefined(config, 'loginScreenBackground', 'assets/img/splash.avif');
    setDefaultIfUndefined(config, 'showLoginSelector', true);
    setDefaultIfUndefined(config, 'defaultTheme', 'Ice-v3');
    setDefaultIfUndefined(config, 'socialLinks', [
        { icon: 'home', href: 'https://github.com/DJZ121/platform', title: 'DJZ Vision' },
    ]);

    s.getConfigWithBranding = function(domain){
        var configCopy = Object.assign({},config)
        if(config.brandingConfig && config.brandingConfig[domain]){
            return Object.assign(configCopy,config.brandingConfig[domain])
        }
        return config
    }
}
