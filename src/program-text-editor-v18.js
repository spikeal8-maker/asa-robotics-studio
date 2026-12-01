/** Editing helpers for the bounded Studio languages. They only edit text;
 * execution and its supported language contract remain owned by the runtime. */
import {tokenizeArduinoSource} from './program-arduino-language-v17.js';

const PYTHON_KEYWORDS=new Set(['and','as','break','continue','def','elif','else','for','from','if','import','in','not','or','pass','return','while']);
const PYTHON_CONSTANTS=new Set(['True','False','None','HIGH','LOW','INPUT','OUTPUT','INPUT_PULLUP','A0','A1','A2','A3','A4','A5']);
const PYTHON_BUILTINS=new Set(['print','range','int','float','abs','min','max','map','constrain','wait','motors','sensors','input','robot','pusher','math','random','pinMode','digitalRead','digitalWrite','analogRead','analogWrite','delay','delayMicroseconds','millis','micros','servoWrite','servoRead','distanceCm','pulseIn','serialAvailable','serialRead']);
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const indentOf=line=>/^\s*/.exec(line)[0].replace(/\r/g,'');
const lineStart=(source,at)=>at<=0?0:source.lastIndexOf('\n',at-1)+1;
const lineEnd=(source,at)=>{const end=source.indexOf('\n',at);return end<0?source.length:end;};

export function tokenizePythonSourceV18(source){
  const lines=[[]];let at=0;
  const emit=(kind,text)=>{const parts=text.split('\n');parts.forEach((part,index)=>{if(index)lines.push([]);if(part)lines.at(-1).push({kind,text:part});});};
  while(at<source.length){
    const start=at,c=source[at];
    if(c==='\n'){emit('plain','\n');at++;continue;}
    if(c==='#'){at=lineEnd(source,at);emit('comment',source.slice(start,at));continue;}
    const prefix=/^(?:[rRuUbBfF]{1,2})?(?:"""|'''|"|')/.exec(source.slice(at));
    if(prefix){
      const quote=prefix[0].endsWith('"""')?'"""':prefix[0].endsWith("'''")?"'''":prefix[0].at(-1);
      at+=prefix[0].length;
      while(at<source.length){if(source[at]==='\\'){at=Math.min(source.length,at+2);continue;}if(source.slice(at,at+quote.length)===quote){at+=quote.length;break;}if(quote.length===1&&source[at]==='\n')break;at++;}
      emit('string',source.slice(start,at));continue;
    }
    const number=/^(?:0[xX][\da-fA-F]+|(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)/.exec(source.slice(at));
    if(number){at+=number[0].length;emit('number',number[0]);continue;}
    const word=/^[A-Za-z_]\w*/.exec(source.slice(at));
    if(word){at+=word[0].length;const name=word[0];emit(PYTHON_KEYWORDS.has(name)?'keyword':PYTHON_CONSTANTS.has(name)?'constant':PYTHON_BUILTINS.has(name)||/^\s*\(/.test(source.slice(at))?'builtin':'plain',name);continue;}
    at++;emit('plain',c);
  }
  return lines;
}

export function tokenizeProgramSourceV18(source,language){return language==='python'?tokenizePythonSourceV18(source):tokenizeArduinoSource(source);}
function codePart(line,language){return tokenizeProgramSourceV18(line,language)[0].map(token=>token.kind==='comment'||token.kind==='string'?' '.repeat(token.text.length):token.text).join('');}
export function programIndentUnitV18(source,language){
  const widths=source.split('\n').filter(line=>line.trim()).map(line=>/^ +/.exec(line)?.[0].length||0).filter(width=>width>0&&width<=8);
  return ' '.repeat(widths.length?Math.min(...widths):language==='python'?4:2);
}
function currentIndent(source,at,language){
  const start=lineStart(source,at),line=source.slice(start,lineEnd(source,at)),explicit=/^[ \t]*/.exec(line)[0];
  if(explicit||line.trim())return explicit;
  const previous=source.slice(0,start).split('\n').reverse().find(value=>value.trim());
  if(!previous)return '';
  return indentOf(previous)+(new RegExp(language==='python'?':\\s*$':'\\{\\s*$').test(codePart(previous,language))?programIndentUnitV18(source,language):'');
}
function edit(from,to,text,selectionStart=from+text.length,selectionEnd=selectionStart){return {from,to,text,selectionStart,selectionEnd};}

// This scanner is only an editing boundary. It does not accept new language
// constructs or decide whether a program can execute.
function editingContext(source,at,language){
  let kind='code',quote='';
  for(let i=0;i<at;i++){
    const c=source[i],next=source[i+1];
    if(kind==='line'){if(c==='\n')kind='code';continue;}
    if(kind==='comment'){if(c==='*'&&next==='/'&&i+1<at){kind='code';i++;}continue;}
    if(kind==='string'){
      if(c==='\\'){i++;continue;}
      if(source.slice(i,i+quote.length)===quote&&i+quote.length<=at){i+=quote.length-1;kind='code';quote='';}
      continue;
    }
    if(language==='python'&&c==='#'){kind='line';continue;}
    if(language!=='python'&&c==='/'&&next==='/'&&i+1<at){kind='line';i++;continue;}
    if(language!=='python'&&c==='/'&&next==='*'&&i+1<at){kind='comment';i++;continue;}
    if(c==='"'||c==="'"){
      quote=language==='python'&&source.slice(i,i+3)===c.repeat(3)&&i+3<=at?c.repeat(3):c;
      kind='string';i+=quote.length-1;
    }
  }
  return {kind,quote};
}

/** Pairing works for physical and virtual keyboards. Comments, escaped
 * quotes and composition remain native text input; a selection is never lost. */
export function programPairEditV24(source,start,end,key,language){
  if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end<start||end>source.length)return null;
  const pairs={'(':')','[':']','{':'}','"':'"',"'":"'"},context=editingContext(source,start,language);
  if(key==='Backspace'&&start===end&&start>0){
    const opening=source[start-1];
    if(pairs[opening]&&pairs[opening]===source[start]&&editingContext(source,start-1,language).kind==='code')return edit(start-1,start+1,'');
    if(context.kind!=='code')return null;
    const from=lineStart(source,start),prefix=source.slice(from,start),unit=programIndentUnitV18(source,language).length;
    if(/^ +$/.test(prefix)){const count=prefix.length%unit||unit;return edit(start-count,start,'');}
    return null;
  }
  const quote=key==='"'||key==="'";
  if(start===end&&source[start]===key){
    const escaped=(/\\+$/.exec(source.slice(0,start))?.[0].length||0)%2===1;
    if(quote&&context.kind==='string'&&context.quote===key&&!escaped)return edit(start,start,'',start+1);
    if(!quote&&')]}'.includes(key)&&context.kind==='code')return edit(start,start,'',start+1);
  }
  if(context.kind!=='code'||!pairs[key])return null;
  if(start!==end)return edit(start,end,key+source.slice(start,end)+pairs[key],start+1,end+1);
  if(quote&&(/[\w\\]/.test(source[start-1]||'')||/[\w]/.test(source[end]||'')))return null;
  if(source[end]&&!/[\s)\]}:;,]/.test(source[end]))return null;
  return edit(start,end,key+pairs[key],start+1);
}

/** Toggle whole selected lines without disturbing their relative indentation. */
export function programCommentEditV24(source,start,end,language){
  const first=lineStart(source,start),last=lineEnd(source,end>start&&source[end-1]==='\n'?end-1:end),marker=language==='python'?'#':'//';
  const lines=source.slice(first,last).split('\n'),nonempty=lines.filter(line=>line.trim());
  const removing=nonempty.length>0&&nonempty.every(line=>line.trimStart().startsWith(marker));
  const changes=[];let offset=first;
  const text=lines.map(line=>{
    const indent=/^[ \t]*/.exec(line)[0].length;
    if(!line.trim()&&lines.length>1){offset+=line.length+1;return line;}
    const remove=removing?marker.length+(line[indent+marker.length]===' '?1:0):0,insert=removing?'':marker+' ';
    changes.push({at:offset+indent,remove,insert:insert.length});offset+=line.length+1;
    return line.slice(0,indent)+insert+line.slice(indent+remove);
  }).join('\n');
  const moved=position=>{
    let adjustment=0;
    for(const change of changes){if(position<change.at)break;adjustment+=change.insert-Math.min(change.remove,position-change.at);}
    return position+adjustment;
  };
  return edit(first,last,text,moved(start),moved(end));
}

export function programKeyboardEditV18(source,start,end,key,shift,language){
  const unit=programIndentUnitV18(source,language),first=lineStart(source,start),prefix=source.slice(first,start);
  if(key==='Enter'){
    const base=/^[ \t]*/.exec(prefix)[0],opens=new RegExp(language==='python'?':\\s*$':'\\{\\s*$').test(codePart(prefix,language)),inner=base+(opens?unit:'');
    if(language!=='python'&&opens&&/^\s*}/.test(source.slice(end,lineEnd(source,end))))return edit(start,end,'\n'+inner+'\n'+base,start+1+inner.length);
    return edit(start,end,'\n'+inner);
  }
  if(key!=='Tab')return null;
  const last=lineEnd(source,end>start&&source[end-1]==='\n'?end-1:end),selected=source.slice(first,last);
  if(!shift&&start===end){const width=unit.length-(prefix.length%unit.length);return edit(start,end,' '.repeat(width));}
  const lines=selected.split('\n'),adjustments=lines.map(line=>shift?-(line.startsWith('\t')?1:Math.min(unit.length,/^ */.exec(line)[0].length)):unit.length);
  const text=lines.map((line,index)=>shift?line.slice(-adjustments[index]):unit+line).join('\n');
  const movedStart=Math.max(first,start+adjustments[0]);
  const movedEnd=end+adjustments.reduce((sum,value)=>sum+value,0);
  return edit(first,last,text,movedStart,Math.max(movedStart,movedEnd));
}

/** Prefer the browser's native edit transaction so Ctrl/Cmd+Z also restores
 * insertions, indentation and snippets. The fallback covers non-browser DOMs. */
export function applyProgramTextEditV18(area,change){
  if(!change)return false;
  const before=area.value,expected=before.slice(0,change.from)+change.text+before.slice(change.to),doc=area.ownerDocument;
  if(expected===before){area.focus();area.setSelectionRange(change.selectionStart,change.selectionEnd);return true;}
  area.focus();area.setSelectionRange(change.from,change.to);
  let native=false;
  if(typeof doc.execCommand==='function')try{native=doc.execCommand('insertText',false,change.text)&&area.value===expected;}catch{}
  if(!native&&area.value!==expected)area.setRangeText(change.text,change.from,change.to,'end');
  area.setSelectionRange(change.selectionStart,change.selectionEnd);
  return true;
}

export function programSnippetEditV18(source,snippet,start,end=start,language='cpp',placement='statement'){
  if(placement==='program'){
    const text=(source.trim()?(source.endsWith('\n')?'\n':'\n\n'):'')+String(snippet).replace(/\r\n/g,'\n').trimEnd()+'\n';
    return edit(source.length,source.length,text);
  }
  const from=clamp(start,0,source.length),to=clamp(end,from,source.length),first=lineStart(source,from),last=lineEnd(source,to),before=source.slice(first,from),after=source.slice(to,last);
  let indent=currentIndent(source,from,language);
  if(before.trim()&&new RegExp(language==='python'?':\\s*$':'\\{\\s*$').test(codePart(before,language)))indent+=programIndentUnitV18(source,language);
  const lines=String(snippet).replace(/\r\n/g,'\n').split('\n'),nonempty=lines.filter(line=>line.trim()),common=nonempty.length?Math.min(...nonempty.map(line=>/^ */.exec(line)[0].length)):0;
  const rendered=lines.map(line=>indent+line.slice(common)).join('\n');
  if(!before.trim()&&!after.trim())return edit(first,last,rendered);
  if(!before.trim())return edit(first,from,rendered+'\n'+before);
  return edit(from,to,'\n'+rendered+(after?'\n'+indent:''));
}

export function programCompletionsV18(source,at,language,entries){
  if(!Number.isInteger(at)||at<0||at>source.length)return null;
  const prefix=source.slice(0,at),match=/[A-Za-z_]\w*(?:(?:\.|::)\w*)*$/.exec(prefix);
  if(!match||match[0].length<2)return null;
  const tokens=tokenizeProgramSourceV18(prefix,language).at(-1),last=tokens.at(-1);
  if(last&&['comment','string'].includes(last.kind))return null;
  const beforeName=tokens.map(token=>['comment','string'].includes(token.kind)?' '.repeat(token.text.length):token.text).join('').slice(0,-match[0].length);
  const declaration=language==='python'?/\bdef[ \t]+$/.test(beforeName):/\b(?:void|int|long|short|float|double|bool|byte|char)[ \t]+$/.test(beforeName);
  const skeleton=language==='python'?declaration:/\bvoid[ \t]+$/.test(beforeName);
  const from=at-match[0].length,to=at+(/^\w*/.exec(source.slice(at))[0].length),hasArguments=/^\s*\(/.test(source.slice(to));
  const query=match[0].toLowerCase(),seen=new Set(),items=[];
  for(const entry of entries){
    const label=entry.completionLabel||entry.command;
    // A function name follows def/void, never a sensor expression or a second
    // declaration keyword. Leave custom names and typed variables untouched.
    if(declaration&&(!skeleton||entry.placement!=='program'))continue;
    if(!entry.completion||!label.toLowerCase().startsWith(query)||seen.has(entry.completion))continue;
    let insertText=declaration?entry.completion.replace(/^(?:def|void)\s+/,''):entry.completion;
    if(hasArguments){const callee=/^([A-Za-z_]\w*(?:(?:\.|::)\w+)*)\s*\(/.exec(insertText);if(callee)insertText=callee[1];}
    seen.add(entry.completion);items.push({label:entry.signature,detail:entry.title,insertText});if(items.length===8)break;
  }
  return items.length?{from,to,caret:at,items}:null;
}
export function programCompletionEditV18(source,from,to,entry,language){
  if(!Number.isInteger(from)||!Number.isInteger(to)||from<0||to<from||to>source.length||typeof entry?.insertText!=='string')return null;
  const indent=currentIndent(source,from,language),text=entry.insertText.replace(/\n/g,'\n'+indent);
  return edit(from,to,text);
}
export function programDropTargetV18(source,pointerY,scrollTop,lineHeight=22.4,paddingTop=12){
  const lines=source.split('\n'),lineIndex=clamp(Math.round((pointerY+scrollTop-paddingTop)/Math.max(1,lineHeight)),0,lines.length);
  const position=lineIndex>=lines.length?source.length:lines.slice(0,lineIndex).reduce((sum,line)=>sum+line.length+1,0);
  return {lineIndex,position,top:paddingTop+lineIndex*lineHeight-scrollTop};
}
