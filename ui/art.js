// Small, deterministic diagrams for the library. These are illustrations only.
function diagram(id) {
  const grid = (n, fn) => Array.from({length:n}, (_, i) => fn(i)).join('');
  const line = (x,y,x2,y2,attrs='') => `<line x1="${x}" y1="${y}" x2="${x2}" y2="${y2}" ${attrs}/>`;
  const dot = (x,y,r=3,fill='currentColor',attrs='') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" ${attrs}/>`;
  const path = (d,extra='') => `<path d="${d}" ${extra}/>`;
  const txt = (x,y,t,extra='') => `<text fill="currentColor" stroke="none" text-anchor="middle" font-family="monospace" x="${x}" y="${y}" ${extra}>${t}</text>`;
  const round = v => v.toFixed(1);
  const art = {
    rules() {
      const xs = [95,124,153,182,211,240,269];
      const curves = [0,1,2,3].map(n => xs.map((x,i) => [x, 89-9*i + [0,1.25,-1,2.5][n]*i*(i-1)*.85]));
      return grid(4,i=>path('M'+curves[i].map(p=>p.map(round).join(',')).join(' L'),i?'stroke-dasharray="4 5" opacity=".55"':'stroke-width="2.4"'))+
        curves[0].slice(0,6).map(p=>dot(...p,3.5)).join('')+dot(269,35,8,'#162931')+txt(269,39,'?','font-size="12" font-weight="bold"')+
        line(81,96,288,96,'opacity=".35"')+line(81,24,81,96,'opacity=".35"')+line(269,45,269,96,'opacity=".25"');
    },
    human() {
      const waves=grid(3,j=>path('M'+grid(181,i=>[i+90,round(60+Math.sin((i-26)/11+j*.92)*Math.sin(i/180*Math.PI)*(12+j*7))].join(',')+' '),`opacity="${1-j*.27}" stroke-width="1.75"`));
      return waves + grid(11,i=>txt(80+i*20,24,'1101001010?'[i],'font-size="12" opacity=".75"'))+
        grid(11,i=>txt(80+i*20,105,'0110101101?'[i],'font-size="12" opacity=".45"'))+
        dot(90,60,3)+dot(270,60,3);
    },
    room() {
      return line(52,60,308,60,'opacity=".45"')+grid(81,i=>{
        let t=i-9;
        let a=t<0?1.1:Math.exp(-t/22)*(t<1?46:7+Math.abs(Math.cos(t*.72))*30)+
          13*Math.exp(-(((t-26)/2.3)**2))+7*Math.exp(-(((t-45)/2)**2));
        return line(60+i*3,60-a,60+i*3,60+a,`opacity="${t<0?.45:1}" stroke-width="1.9"`);
      });
    },
    bugs() {
      return grid(5,i=> {
        let w=[37,25,17,9,6][i], y=27+i*16;
        return grid(2,j=>line(86+j*101-w,y,86+j*101+w,y,`stroke-width="5" opacity="${.25+i*.08}"`))+
          line(136-7,y,136+7,y,'stroke-width="5"');
      })+path('M232 60h22m-8-8 8 8-8 8','stroke-width="2"')+
        path('M279 40h-7v40h7m17 0h7V40h-7','stroke-width="2"')+
        line(281,60,294,60,'stroke-width="5"');
    },
    odds() {
      return grid(17,x=>grid(7,y=>{
        let d=Math.min(6.5,6.5*Math.exp(-(((x-8)/3.5)**2)));
        let hot=x>=12&&y===6;
        let lit=6-y<d-.3;
        return dot(76+13*x,21+13*y,hot?4.3:3.6,'currentColor',`stroke="none" opacity="${hot?1:lit?.68:.12}"`)
      }))+path('M226 92v14h65V92','stroke-width="1.2" opacity=".8"');
    },
    cpu() {
      let edges='';
      for(let i=0;i<7;i++){
        let p=-26+i*9;
        for(let sign of [-1,1]){
          edges+=line(180+p,60+sign*34,180+p,60+sign*43);
          let w=56+Math.abs(p)*1.45;
          edges+=path(`M${180+34*sign} ${60+p} h${sign*14} l${sign*9} ${p*.45} H${180+sign*w}`,'opacity=".7"')+dot(180+sign*w,60+p*1.45,2.2);
        }
      }
      return edges+'<rect x="146" y="26" width="68" height="68" rx="7" stroke-width="2"/><rect x="153" y="33" width="54" height="54" rx="4" opacity=".6"/>'+
        grid(4,i=>`<rect x="${159+i%2*23}" y="${39+Math.floor(i/2)*23}" width="19" height="19" rx="2" fill="currentColor" opacity="${.5+i*.14}"/>`);
    }
  };
  return `<svg viewBox="0 0 360 120" aria-hidden="true" stroke="currentColor" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.6">${art[id]()}</svg>`;
}
