import{p as D}from"./chunk-JWPE2WC7-CfLHJVFI.js";import{_ as f,Q as y,T as z,d as E,l as B,b as F,a as P,v as A,x as W,g as _,s as N,O as L,R as M,B as O}from"./mermaid.core-BFxQdWLn.js";import{p as Y}from"./cynefin-EF2NZ3EQ-D60OXjR6.js";import"./index-Bq8qYEtH.js";import"./_openfilm-page-copy_react-427Y1tjI.js";import"./_commonjsHelpers-CE1G-McA.js";import"./index-BCUHxXpx.js";import"./base-XDIF4KhH.js";import"./jsx-runtime-DsgDx4DN.js";import"./_openfilm-page-copy_react-dom-DTdl3LLo.js";import"./index-CeSOlDzF.js";import"./SettingsModal-Sl6oCC3f.js";import"./AudioList-u3CRceLq.js";import"./community-tutorials-DQnHnUOt.js";var I=M.packet,$=class{constructor(){this.packet=[],this.setAccTitle=F,this.getAccTitle=P,this.setDiagramTitle=A,this.getDiagramTitle=W,this.getAccDescription=_,this.setAccDescription=N}static{f(this,"PacketDB")}getConfig(){const t=y({...I,...L().packet});return t.showBits&&(t.paddingY+=10),t}getPacket(){return this.packet}pushWord(t){t.length>0&&this.packet.push(t)}clear(){O(),this.packet=[]}},j=1e4,G=f((t,e)=>{D(t,e);let r=-1,o=[],s=1;const{bitsPerRow:l}=e.getConfig();for(let{start:a,end:i,bits:d,label:g}of t.blocks){if(a!==void 0&&i!==void 0&&i<a)throw new Error(`Packet block ${a} - ${i} is invalid. End must be greater than start.`);if(a??=r+1,a!==r+1)throw new Error(`Packet block ${a} - ${i??a} is not contiguous. It should start from ${r+1}.`);if(d===0)throw new Error(`Packet block ${a} is invalid. Cannot have a zero bit field.`);for(i??=a+(d??1)-1,d??=i-a+1,r=i,B.debug(`Packet block ${a} - ${r} with label ${g}`);o.length<=l+1&&e.getPacket().length<j;){const[c,p]=H({start:a,end:i,bits:d,label:g},s,l);if(o.push(c),c.end+1===s*l&&(e.pushWord(o),o=[],s++),!p)break;({start:a,end:i,bits:d,label:g}=p)}}e.pushWord(o)},"populate"),H=f((t,e,r)=>{if(t.start===void 0)throw new Error("start should have been set during first phase");if(t.end===void 0)throw new Error("end should have been set during first phase");if(t.start>t.end)throw new Error(`Block start ${t.start} is greater than block end ${t.end}.`);if(t.end+1<=e*r)return[t,void 0];const o=e*r-1,s=e*r;return[{start:t.start,end:o,label:t.label,bits:o-t.start},{start:s,end:t.end,label:t.label,bits:t.end-s}]},"getNextFittingBlock"),C={parser:{yy:void 0},parse:f(async t=>{const e=await Y("packet",t),r=C.parser?.yy;if(!(r instanceof $))throw new Error("parser.parser?.yy was not a PacketDB. This is due to a bug within Mermaid, please report this issue at https://github.com/mermaid-js/mermaid/issues.");B.debug(e),G(e,r)},"parse")},K=f((t,e,r,o)=>{const s=o.db,l=s.getConfig(),{rowHeight:a,paddingY:i,bitWidth:d,bitsPerRow:g}=l,c=s.getPacket(),p=s.getDiagramTitle(),u=a+i,n=u*(c.length+1)-(p?0:a),h=d*g+2,k=z(e);k.attr("viewBox",`0 0 ${h} ${n}`),E(k,n,h,l.useMaxWidth);for(const[v,m]of c.entries())Q(k,m,v,l);k.append("text").text(p).attr("x",h/2).attr("y",n-u/2).attr("dominant-baseline","middle").attr("text-anchor","middle").attr("class","packetTitle")},"draw"),Q=f((t,e,r,{rowHeight:o,paddingX:s,paddingY:l,bitWidth:a,bitsPerRow:i,showBits:d,bitOrder:g})=>{const c=t.append("g"),p=r*(o+l)+l,u=g==="descending";for(const n of e){const h=n.end-n.start+1,k=n.start%i,m=(u?i-k-h:k)*a+1,b=h*a-s;if(c.append("rect").attr("x",m).attr("y",p).attr("width",b).attr("height",o).attr("class","packetBlock"),c.append("text").attr("x",m+b/2).attr("y",p+o/2).attr("class","packetLabel").attr("dominant-baseline","middle").attr("text-anchor","middle").text(n.label),!d)continue;const[S,T]=u?[n.end,n.start]:[n.start,n.end],w=h===1,x=p-2;c.append("text").attr("x",m+(w?b/2:0)).attr("y",x).attr("class","packetByte start").attr("dominant-baseline","auto").attr("text-anchor",w?"middle":"start").text(S),w||c.append("text").attr("x",m+b).attr("y",x).attr("class","packetByte end").attr("dominant-baseline","auto").attr("text-anchor","end").text(T)}},"drawWord"),R={draw:K},U={byteFontSize:"10px",startByteColor:"black",endByteColor:"black",labelColor:"black",labelFontSize:"12px",titleColor:"black",titleFontSize:"14px",blockStrokeColor:"black",blockStrokeWidth:"1",blockFillColor:"#efefef"},X=f(({packet:t}={})=>{const e=y(U,t);return`
	.packetByte {
		font-size: ${e.byteFontSize};
	}
	.packetByte.start {
		fill: ${e.startByteColor};
	}
	.packetByte.end {
		fill: ${e.endByteColor};
	}
	.packetLabel {
		fill: ${e.labelColor};
		font-size: ${e.labelFontSize};
	}
	.packetTitle {
		fill: ${e.titleColor};
		font-size: ${e.titleFontSize};
	}
	.packetBlock {
		stroke: ${e.blockStrokeColor};
		stroke-width: ${e.blockStrokeWidth};
		fill: ${e.blockFillColor};
	}
	`},"styles"),dt={parser:C,get db(){return new $},renderer:R,styles:X};export{dt as diagram};
