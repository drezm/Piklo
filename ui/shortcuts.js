'use strict'
// Both the editable text fields and the global shortcut registry use this format.
const Shortcuts=(()=>{
 const modifiers=['Ctrl','Alt','Shift','Super']
 const aliases={control:'Ctrl',ctrl:'Ctrl',контрол:'Ctrl',альт:'Alt',alt:'Alt',shift:'Shift',шифт:'Shift',win:'Super',windows:'Super',super:'Super',meta:'Super',prtsc:'PrintScreen',prtscr:'PrintScreen',prtscn:'PrintScreen',print:'PrintScreen',пробел:'Space',ins:'Insert',del:'Delete',pgup:'PageUp',pgdn:'PageDown',return:'Enter',esc:'Escape',arrowleft:'Left',arrowright:'Right',arrowdown:'Down',arrowup:'Up'}
 const named=['Space','Tab','Enter','Escape','Backspace','Delete','Insert','Home','End','PageUp','PageDown','Up','Down','Left','Right','PrintScreen','ScrollLock','numadd','numsub','numdec','numdiv','nummult']
 for(const name of named)aliases[name.toLowerCase()]=name
 const punctuation={Minus:'-',Equal:'=',BracketLeft:'[',BracketRight:']',Semicolon:';',Quote:"'",Comma:',',Period:'.',Slash:'/',Backslash:'\\',Backquote:'`'}
 const ru='ёйцукенгшщзхъфывапролджэячсмитьбю'
 const en="`QWERTYUIOP[]ASDFGHJKL;'ZXCVBNM,."
 function token(text){
  let s=text.trim().toLowerCase()
  if(Object.hasOwn(aliases,s))return aliases[s]
  if(s.length===1&&ru.includes(s))return en[ru.indexOf(s)]
  if(/^(?:[a-z0-9]|f(?:[1-9]|1\d|2[0-4]))$/.test(s))return s.toUpperCase()
  if(/^num(?:pad)?\d$/.test(s))return 'num'+s.at(-1)
  if(Object.values(punctuation).includes(s))return s
 }
 function parse(text){
  if(typeof text!=='string')return null
  const s=text.trim().replace(/print\s+screen/gi,'PrintScreen').replace(/\s*\+\s*/g,'+').replace(/\s+/g,'+')
  if(!s)return ''
  const parts=s.split('+').map(token)
  const key=parts.pop()
  if(!key||modifiers.includes(key)||parts.some(k=>!modifiers.includes(k))||new Set(parts).size!==parts.length)return null
  if(!parts.length&&!/^(F\d+|PrintScreen|ScrollLock|Insert)$/.test(key))return null
  return [...modifiers.filter(m=>parts.includes(m)),key].join('+')
 }
 function fromEvent(e){
  const code=e.code||''
  const specials={NumpadAdd:'numadd',NumpadSubtract:'numsub',NumpadMultiply:'nummult',NumpadDecimal:'numdec',NumpadDivide:'numdiv',NumpadEnter:'Enter'}
  const key=punctuation[code]||specials[code]||token(code.replace(/^(Key|Digit)/,''))||token(e.key||'')
  if(!key)return null
  return parse([e.ctrlKey?'Ctrl':'',e.altKey?'Alt':'',e.shiftKey?'Shift':'',e.metaKey?'Super':'',key].filter(Boolean).join('+'))
 }
 function validate(values,names){
  const shortcuts={},errors={},seen=new Map()
  for(const [name,title] of Object.entries(names)){
   const combo=parse(values[name]??'')
   if(combo===null){errors[name]='Введите сочетание, например Ctrl+Shift+S, F8 или PrintScreen.';continue}
   shortcuts[name]=combo
   if(!combo)continue
   if(combo==='Ctrl+Alt+F10'){errors[name]='Ctrl+Alt+F10 останавливает запись. Выберите другие клавиши.';continue}
   if(seen.has(combo)){
    const other=seen.get(combo)
    errors[name]='Уже назначено для «'+names[other]+'».'
    errors[other]='Также указано для «'+title+'».'
   }else seen.set(combo,name)
  }
  return {shortcuts,errors}
 }
 return {parse,fromEvent,validate}
})()
if(typeof module!=='undefined')module.exports=Shortcuts
