(function(){
  function scorePassword(p){
    if(!p) return 0;
    const weakList = ['123456','password','qwerty','111111','123123','admin','root'];
    if(weakList.includes(p.toLowerCase())) return 0;
    let score = 0;
    if(p.length >= 8) score++;
    if(/[a-z]/.test(p) && /[A-Z]/.test(p)) score++;
    if(/\d/.test(p)) score++;
    if(/[^A-Za-z0-9]/.test(p)) score++;
    if(score <= 1) return 0; // 弱
    if(score === 2) return 1; // 一般
    return 2; // 强
  }

  function strengthText(s){
    if(s===0) return {text:'弱', color:'red'};
    if(s===1) return {text:'一般', color:'orange'};
    return {text:'强', color:'green'};
  }

  function ensureIndicator(passEl){
    // 找到紧邻的 indicator，否则创建一个
    let ind = passEl.nextElementSibling;
    if(ind && ind.classList && ind.classList.contains('pw-strength-indicator')) return ind;
    ind = document.createElement('div');
    ind.className = 'pw-strength-indicator';
    ind.style.marginTop = '6px';
    passEl.parentNode.insertBefore(ind, passEl.nextSibling);
    return ind;
  }

  function attachToForm(form){
    // 支持常见 password 字段名
    const pass = form.querySelector('input[type=password][name*=pass], input[type=password][id*=pass], input[type=password]');
    if(!pass) return;
    const ind = ensureIndicator(pass);
    let confirmTriggered = false;

    function update(){
      const s = scorePassword(pass.value);
      const st = strengthText(s);
      ind.textContent = `密码强度：${st.text}`;
      ind.style.color = st.color;
      ind.dataset.strength = s;
    }

    pass.addEventListener('input', update);

    form.addEventListener('submit', function(e){
      if(confirmTriggered){
        confirmTriggered = false;
        return;
      }
      const s = Number(ind.dataset.strength || 0);
      if(s === 0){
        e.preventDefault();
        e.stopImmediatePropagation();
        alert('密码强度太弱，请修改密码（建议：8+字符，含大小写、数字与符号）');
        pass.focus();
        return false;
      }
      if(s === 1){
        e.preventDefault();
        e.stopImmediatePropagation();
        if(confirm('密码强度为一般，是否仍要继续注册？')){
          confirmTriggered = true;
          $(form).trigger('submit');
        }
        return false;
      }
      // s===2 允许提交
    });

    // 初始化显示
    update();
  }

  document.addEventListener('DOMContentLoaded', function(){
    // 仅在注册表单上启用密码强度检查：
    // - 表单 id/name 包含 reg 或 register
    // - 或 action 包含 /register 或 /signup
    // - 或该表单位于 id 为 register_window 的注册模态内
    const forms = Array.from(document.querySelectorAll('form'));
    forms.forEach(f => {
      const id = (f.id||'').toLowerCase();
      const name = (f.name||'').toLowerCase();
      const action = (f.getAttribute('action')||'').toLowerCase();
      const inRegisterModal = !!f.closest && !!f.closest('#register_window');
      const looksLikeRegister = id.includes('reg') || id.includes('register') || name.includes('reg') || name.includes('register') || action.includes('register') || action.includes('signup') || inRegisterModal;
      if(looksLikeRegister){
        attachToForm(f);
      }
    });
  });
})();
