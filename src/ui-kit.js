const icons={
 cube:'<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z"/><path d="m4 7.5 8 4.5 8-4.5M12 12v9"/>',
 field:'<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18M15 3v18M3 9h18M3 15h18"/>',
 image:'<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8" cy="8" r="1.5"/><path d="m3 17 5-5 4 4 4-6 5 7"/>',
 robot:'<rect x="5" y="7" width="14" height="12" rx="4"/><path d="M12 3v4M2 11v5M22 11v5M9 16h6"/><circle cx="9" cy="11" r="1"/><circle cx="15" cy="11" r="1"/>',
 chip:'<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/><rect x="9" y="9" width="6" height="6" rx="1"/>',
 code:'<path d="m7 6-5 6 5 6m10-12 5 6-5 6m-3-15-4 18"/>',
 save:'<path d="M4 3h13l4 4v14H3V3h1Z"/><path d="M7 3v6h10V3M7 21v-8h10v8"/>',
 check:'<path d="m5 12 4 4L19 6"/>',
 menu:'<circle cx="12" cy="5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="19" r="1"/>',
 help:'<circle cx="12" cy="12" r="9"/><path d="M9.2 8a3 3 0 0 1 5.5 1.5c0 2-2.7 2.1-2.7 4"/><path d="M12 17h.01"/>',
 select:'<path d="m5 3 1.8 17 4.2-5.1 4 6.1 3-2-4-6.1 6-1.2L5 3Z"/>',
 move:'<path d="M12 2v20M2 12h20m-13-7 3-3 3 3m-6 14 3 3 3-3M5 9l-3 3 3 3m14-6 3 3-3 3"/>',
 rotate:'<path d="M3 11a9 9 0 1 1 2.6 7.3M3 5v6h6"/>',
 plus:'<path d="M12 5v14M5 12h14"/>',
 minus:'<path d="M5 12h14"/>',
 trash:'<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/>',
 play:'<path d="m8 4 12 8-12 8V4Z" fill="currentColor" stroke-width="1"/>',
 pause:'<path d="M8 5v14M16 5v14" stroke-width="4"/>',
 reset:'<path d="M4 10a8 8 0 1 1 1.5 8M4 4v6h6"/>',
 collapse:'<path d="m14 6-6 6 6 6m6-12-6 6 6 6"/>',
 expand:'<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/>',
 fit:'<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/><circle cx="12" cy="12" r="3"/>',
 eye:'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
 panel:'<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18"/>',
 search:'<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/>',
 undo:'<path d="m7 4-5 5 5 5M2 9h12a6 6 0 0 1 0 12h-3"/>',
 redo:'<path d="m17 4 5 5-5 5M22 9H10a6 6 0 0 0 0 12h3"/>',
 download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',
 upload:'<path d="M12 16V4m-5 5 5-5 5 5M4 16v5h16v-5"/>',
 grid:'<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18M15 3v18M3 9h18M3 15h18"/>',
 sensor:'<circle cx="12" cy="12" r="2"/><path d="M7 7a7 7 0 0 0 0 10M17 7a7 7 0 0 1 0 10M4 4a11 11 0 0 0 0 16M20 4a11 11 0 0 1 0 16"/>',
 layers:'<path d="m12 3 10 5-10 5L2 8l10-5Zm-9 9 9 5 9-5M3 16l9 5 9-5"/>',
 wire:'<circle cx="6" cy="18" r="3"/><circle cx="18" cy="6" r="3"/><path d="m8 16 8-8"/>',
 power:'<path d="M12 2v10M6 5a9 9 0 1 0 12 0"/>',
 chevron:'<path d="m8 5 7 7-7 7"/>',
 close:'<path d="m6 6 12 12M6 18 18 6"/>',
 ruler:'<path d="m3 17 14-14 4 4L7 21l-4-4Zm3-3 2 2m2-6 2 2m2-6 2 2"/>',
 wheel:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/><path d="M12 3v6M21 12h-6M12 21v-6M3 12h6"/>',
 keyboard:'<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M5 9h1m3 0h1m3 0h1m3 0h1M5 12h1m3 0h1m3 0h1m3 0h1M7 16h10"/>',
 user:'<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>'
};
function icon(name,size=18){return '<svg width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(icons[name]||icons.cube)+'</svg>';}

function thumbnail(type){
 let body='';
 if(type==='wall')body='<path d="m13 34 51-20 10 7v34L23 72 13 65Z" fill="#cbcfd7"/><path d="m23 40 51-19v34L23 72Z" fill="#e1e4eb"/><path d="m13 34 51-20 10 7-51 19Z" fill="#f0f2f6"/>';
 if(type==='block')body='<path d="m9 48 45-18 26 12-45 19Z" fill="#e9e5df"/><path d="m9 48 26 13v15L9 64Z" fill="#bbb6af"/><path d="m35 61 45-19v15L35 76Z" fill="#d8d3cc"/>';
 if(type==='ball')body='<ellipse cx="45" cy="71" rx="24" ry="6" fill="#3c4b6820"/><circle cx="45" cy="42" r="26" fill="#f08076"/><path d="M31 24a24 24 0 0 1 27 0" fill="none" stroke="#f7afa3" stroke-width="5" stroke-linecap="round"/>';
 if(type==='can')body='<ellipse cx="45" cy="71" rx="21" ry="5" fill="#3c4b6818"/><path d="M27 24h36v42c0 10-36 10-36 0Z" fill="#c0c9d2"/><path d="M35 27v40" stroke="#eff2f5" stroke-width="6"/><ellipse cx="45" cy="24" rx="18" ry="7" fill="#e7edf1" stroke="#a5b0bd"/><ellipse cx="45" cy="24" rx="12" ry="4" fill="#c7d1da"/><path d="M28 37q17 9 34 0M28 48q17 9 34 0M28 59q17 9 34 0" fill="none" stroke="#a8b4c1"/>';
 if(type==='ramp')body='<path d="m12 68 44-49 23 7-45 50Z" fill="#b7c7e0"/><path d="m34 76 45-50v35Z" fill="#8c9db7"/><path d="m12 68 22 8" stroke="#e0e8f5"/>';
 if(type==='platform')body='<path d="m12 40 44-18 23 12-44 18Z" fill="#c3d3ed"/><path d="m12 40 23 12v17L12 57Z" fill="#91a9ca"/><path d="m35 52 44-18v17L35 69Z" fill="#a8bddd"/>';
 if(type==='hill')body='<path d="m8 65 27-32 20-8 27 29-28 18-20-23Z" fill="#c1d2eb"/><path d="m34 49 20 23 28-18-27-29Z" fill="#9cb4d6"/><path d="m8 65 26-16 20 23-24 7Z" fill="#d9e3f3"/>';
 if(type==='arch')body='<path d="M15 67V38a27 27 0 0 1 54 0v29H55V39a13 13 0 0 0-26 0v28Z" fill="#d7d3cc"/><path d="M15 67V38a27 27 0 0 1 54 0" fill="none" stroke="#eeebe6" stroke-width="5"/>';
 if(type==='wheels')body='<ellipse cx="45" cy="46" rx="26" ry="31" fill="#333e4c"/><ellipse cx="51" cy="46" rx="21" ry="27" fill="#172333"/><ellipse cx="54" cy="46" rx="14" ry="20" fill="#e4e7ec"/><ellipse cx="54" cy="46" rx="6" ry="9" fill="#aab3c1"/><path d="m30 22 10 8m-19 9 11 4m-12 11 11-2m-5 17 9-8" stroke="#526070" stroke-width="4"/>';
 if(type==='motor')body='<rect x="17" y="26" width="51" height="31" rx="6" fill="#f4c539"/><rect x="12" y="30" width="22" height="23" rx="4" fill="#c3cbd4"/><rect x="8" y="33" width="10" height="17" rx="3" fill="#4b5665"/><circle cx="56" cy="42" r="9" fill="#e2ae22"/><rect x="60" y="39" width="17" height="6" rx="2" fill="#cbd3dd"/>';
 if(type==='sensor')body='<rect x="10" y="24" width="70" height="37" rx="4" fill="#347ab3"/><circle cx="29" cy="42" r="15" fill="#c9d6df"/><circle cx="61" cy="42" r="15" fill="#c9d6df"/><circle cx="29" cy="42" r="11" fill="#425766"/><circle cx="61" cy="42" r="11" fill="#425766"/><path d="M37 62v11m6-11v11m6-11v11m6-11v11" stroke="#c9a56d" stroke-width="3"/>';
 if(type==='chassis')body='<path d="m13 51 37-29 30 15-37 31Z" fill="#e9e5d9"/><path d="m13 51 30 17v5L13 56Z" fill="#cbc4b0"/><path d="m43 68 37-31v5L43 73Z" fill="#d6cfbd"/><g fill="#a4a698"><ellipse cx="30" cy="49" rx="3" ry="2"/><ellipse cx="48" cy="35" rx="3" ry="2"/><ellipse cx="63" cy="43" rx="3" ry="2"/><ellipse cx="45" cy="59" rx="3" ry="2"/></g>';
 if(type==='board')body='<path d="m14 27 64 7v38l-64-7Z" fill="#218d96"/><path d="m18 27 58 7" stroke="#274454" stroke-width="7"/><path d="m18 62 58 7" stroke="#274454" stroke-width="6"/><rect x="7" y="37" width="21" height="15" rx="2" fill="#c5cfd8"/><path d="m37 42 24 3v13l-24-3Z" fill="#284152"/><circle cx="66" cy="50" r="3" fill="#8bc999"/>';
 if(type==='driver')body='<rect x="19" y="25" width="54" height="44" rx="4" fill="#d5665c"/><path d="M28 21v28m8-28v28m8-28v28m8-28v28m8-28v28" stroke="#273442" stroke-width="5"/><rect x="14" y="49" width="14" height="15" rx="2" fill="#3996bd"/><rect x="63" y="49" width="15" height="15" rx="2" fill="#3996bd"/><circle cx="45" cy="59" r="6" fill="#c7d3dc"/>';
 if(type==='battery')body='<rect x="12" y="24" width="66" height="44" rx="6" fill="#354358"/><rect x="18" y="30" width="54" height="13" rx="6" fill="#7d8994"/><rect x="18" y="49" width="54" height="13" rx="6" fill="#7d8994"/><path d="M25 30v13m38 6v13" stroke="#bbc4cd" stroke-width="4"/>';
 if(type==='bracket')body='<path d="m24 59 22-9V19l17-6v45L35 72Z" fill="#4e73d1"/><path d="m35 72 28-14 12 6-29 13Z" fill="#7d9aea"/><circle cx="55" cy="30" r="4" fill="#263d72"/><circle cx="55" cy="46" r="4" fill="#263d72"/>';
 return '<svg class="thumbnail" viewBox="0 0 90 85" fill="none" aria-hidden="true">'+body+'</svg>';
}


Object.assign(icons,{
 text:'<path d="M4 5h16M12 5v15M8 20h8M4 5v3M20 5v3"/>',
 duplicate:'<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V3H3v13h5M11 14.5h7M14.5 11v7"/>',
 clipboard:'<rect x="5" y="5" width="15" height="17" rx="2"/><rect x="9" y="2" width="7" height="6" rx="2"/><path d="M9 13h7M9 17h5"/>',
 shuffle:'<path d="M3 5h3c5 0 6 14 11 14h4m-4-4 4 4-4 3M3 19h3c2 0 3-2 4-4m4-6c1-2 2-4 4-4h3m-4-3 4 3-4 4"/>',
 stop:'<rect x="6" y="6" width="12" height="12" rx="1" fill="currentColor" stroke-width="1"/>',
 lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/>',
 unlock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 7.5-2M12 14v3"/>',
 pin:'<path d="m9 3 8 2-3 6 3 4-6-1-4 5-1-6-3-3 6-2V3Z"/><path d="m11 14-5 7"/>',

 info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/>',
 plate:'<path d="m3 8 9-5 9 5v8l-9 5-9-5V8Zm0 0 9 5 9-5M12 13v8"/><path d="m8 7 4-2 4 2-4 2-4-2Z"/>',
 motor:'<rect x="4" y="6" width="13" height="12" rx="3"/><path d="M17 10h5v4h-5M2 9h2M2 15h2"/><circle cx="11" cy="12" r="3"/>',
 battery:'<rect x="3" y="5" width="18" height="15" rx="2"/><path d="M8 5V2h8v3M7 9v7M5 12h4M15 12h4"/>',
 fastener:'<path d="m7 3 10 0 4 5-4 5H7L3 8l4-5Zm3 10v8h4v-8M10 16h4M10 19h4"/><circle cx="12" cy="8" r="2"/>',
 servo:'<rect x="5" y="8" width="14" height="13" rx="2"/><path d="M12 8V3M7 3h10M2 11h3m14 0h3M8 17h8"/>',
 tracks:'<rect x="2" y="6" width="20" height="12" rx="6"/><circle cx="8" cy="12" r="3"/><circle cx="16" cy="12" r="3"/><path d="M7 3v3m5-3v3m5-3v3M7 18v3m5-3v3m5-3v3"/>',
 target:'<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>',
 topview:'<rect x="4" y="4" width="16" height="16" rx="1"/><path d="M4 9h16M9 4v16"/>',
 frontview:'<rect x="4" y="5" width="16" height="14" rx="1"/><path d="M4 14h16M8 19v2M16 19v2"/>',
 pencil:'<path d="m4 16-1 5 5-1L20 8l-4-4L4 16Zm10-10 4 4"/>',
 line:'<path d="m4 20 16-16"/><circle cx="4" cy="20" r="2"/><circle cx="20" cy="4" r="2"/>',
 eraser:'<path d="m3 14 10-11 8 8-8 10H9l-6-7Zm4-4 8 8M13 21h9"/>',
 flag:'<path d="M5 22V3m0 0h14l-4 5 4 5H5"/>',
 hand:'<path d="M7 12V6.5a1.5 1.5 0 0 1 3 0V12M10 10V3.5a1.5 1.5 0 0 1 3 0V12M13 10V5a1.5 1.5 0 0 1 3 0v7M16 10V7.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1c-2.2 0-4-1-5.3-2.8l-3.3-4.5a1.6 1.6 0 0 1 2.4-2.1L8 14"/>',
 orbit:'<ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(-25 12 12)"/><circle cx="12" cy="12" r="3"/><path d="M19 3h3v4M22 3l-3 4"/>',
 copy:'<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V3H3v13h5"/>',
 magnet:'<path d="M5 3v10a7 7 0 0 0 14 0V3h-4v10a3 3 0 0 1-6 0V3H5Zm0 5h4m6 0h4"/>',
 tune:'<path d="M3 6h18M3 18h18M8 3v6M16 15v6M3 12h18M14 9v6"/>',
 inventory:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 5V2h8v3M3 10h18M9 15h6"/>',
 source:'<path d="M14 3h7v7m0-7L10 14M11 3H3v18h18v-8"/>',
 mountain:'<path d="m2 20 8-15 12 15H2Zm5-9 3 2 2-3"/>'
});
export {icon,thumbnail};
