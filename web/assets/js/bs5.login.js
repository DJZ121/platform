var loginForm = $('#login-form')
var registerForm = $('#register-form')
var cachedLoginInfo = localStorage.getItem('ShinobiLogin_'+location.host)
var cachedMachineId = localStorage.getItem('ShinobiAuth_'+location.host)
var registerWindow = $('#register_window')
var registerBackdrop = null
function generateId(x){
    if(!x){x=10};var t = "";var p = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
    for( var i=0; i < x; i++ )
        t += p.charAt(Math.floor(Math.random() * p.length));
    return t;
}
function onSelectorChange(form,el){
    try{
        var theParam = el.attr('selector')
        var theValue = el.val()
        var theSelected = el.find('option:selected').text()
        form.find(`.${theParam}_input`).hide()
        form.find(`.${theParam}_${theValue}`).show()
        form.find(`.${theParam}_text`).text(theSelected)
    }catch(err){
        console.log(err)
    }
}
function openRegisterWindow(){
    if(!registerWindow.length)return
    if(window.bootstrap && bootstrap.Modal){
        bootstrap.Modal.getOrCreateInstance(registerWindow[0]).show()
        return
    }
    if(!registerBackdrop){
        registerBackdrop = $('<div class="modal-backdrop fade show"></div>')
        $('body').append(registerBackdrop)
    }
    $('body').addClass('modal-open')
    registerWindow.addClass('show').css('display','block').attr('aria-modal','true').attr('role','dialog')
}
function closeRegisterWindow(){
    if(!registerWindow.length)return
    if(window.bootstrap && bootstrap.Modal){
        bootstrap.Modal.getOrCreateInstance(registerWindow[0]).hide()
        return
    }
    registerWindow.removeClass('show').css('display','none').removeAttr('aria-modal').removeAttr('role')
    $('body').removeClass('modal-open')
    if(registerBackdrop){
        registerBackdrop.remove()
        registerBackdrop = null
    }
}
if(!cachedMachineId){
    cachedMachineId = generateId(20)
    localStorage.setItem('ShinobiAuth_'+location.host,cachedMachineId)
}
$(document).ready(function(){
    $('#machineID').val(cachedMachineId)
    loginForm.find('[selector]').change(function(){
        var el = $(this)
        onSelectorChange(loginForm, el)
    }).change();
    if(registerForm.length){
        registerForm.attr('novalidate', 'novalidate')
        registerForm.find('[name="mail"],[name="pass"],[name="password_again"]').prop('required',true)
        registerForm.find('[required]').not('[name="mail"],[name="pass"],[name="password_again"]').prop('required',false)
        $('[data-bs-target="#register_window"]').off('click.register').on('click.register',function(e){
            e.preventDefault()
            openRegisterWindow()
        })
        registerWindow.off('click.registerClose').on('click.registerClose','[data-bs-dismiss="modal"]',function(e){
            e.preventDefault()
            closeRegisterWindow()
        })
        registerForm.find('[selector]').change(function(){
            var el = $(this)
            onSelectorChange(registerForm, el)
        }).change();
        registerForm.on('change','[detail]',function(){
            var details = {}
            registerForm.find('[detail]').each(function(){
                var el = $(this)
                details[el.attr('detail')] = el.val()
            })
            registerForm.find('[name="details"]').val(JSON.stringify(details))
        }).find('[detail]').first().trigger('change')
        registerForm.submit(function(e){
            e.preventDefault()
            var formValues = registerForm.serializeObject()
            if(!formValues.mail || !formValues.pass || !formValues.password_again){
                $('#register-message').removeClass('d-none alert-success').addClass('alert-danger').text('Email、密码和确认密码不能为空。')
                return false
            }
            if(formValues.pass !== formValues.password_again){
                $('#register-message').removeClass('d-none alert-success').addClass('alert-danger').text('两次输入的密码不一致。')
                return false
            }
            $.post(registerForm.attr('action'),{data: JSON.stringify(formValues)},function(data){
                var messageBox = $('#register-message')
                if(data && data.ok){
                    messageBox.removeClass('d-none alert-danger').addClass('alert-success').text(data.msg || '注册已提交，请等待审核。')
                    registerForm[0].reset()
                    registerForm.find('[name="details"]').val('{}')
                    registerForm.find('[selector]').change()
                }else{
                    messageBox.removeClass('d-none alert-success').addClass('alert-danger').text((data && data.msg) || '注册失败。')
                }
            })
            return false
        })
    }
})
loginForm.submit(function(e){
    $('#login-message').remove()
    var formValues = loginForm.serializeObject()
    if(formValues.remember){
        localStorage.setItem('ShinobiLogin_'+location.host,JSON.stringify({
            mail: formValues.mail,
            pass: formValues.pass,
            function: formValues.function
        }))
    }else{
        localStorage.removeItem('ShinobiLogin_'+location.host)
    }
    if(googleSignIn)googleSignOut();
})
if(cachedLoginInfo){
    cachedLoginInfo = JSON.parse(cachedLoginInfo)
    $.each(cachedLoginInfo,function(n,v){
        var el = loginForm.find('[name="'+n+'"]')
        if(el.attr('type') === 'checkbox'){
            el.prop('checked',true)
        }else{
            el.val(v)
        }
    })
    loginForm.find('[name="remember"]').prop('checked',true)
    loginForm.submit()
}
$('[name="function"]').change(function(){
    var removeClass='btn-danger btn-primary btn-success btn-warning'
    var addClass='btn-success'
    switch($(this).val()){
        case'streamer':
            addClass='btn-warning'
        break;
        case'admin':
            addClass='btn-primary'
        break;
        case'super':
            addClass='btn-danger'
        break;
    }
    $('#login-submit').removeClass(removeClass).addClass(addClass)
})
