(() => {
  'use strict';

  const NAVY=[7,17,31], BLUE=[24,105,211], PALE=[240,246,253], INK=[22,28,36], GREY=[78,88,101], LINE=[55,61,69];
  let BRAND='Sperin Services';
  const DEFAULT_BLUE=[24,105,211];

  function v(cert,key,worksheet=false,keep=false){
    if(worksheet && !keep) return '';
    const value=cert?.fields?.[key];
    if(value===undefined||value===null) return '';
    return String(value);
  }
  function val(value,worksheet=false,keep=false){
    if(worksheet && !keep) return '';
    if(value===undefined||value===null) return '';
    return String(value);
  }
  function fmtDate(value){
    if(!value) return '';
    const d=new Date(String(value)+(String(value).length===10?'T12:00:00':''));
    return Number.isNaN(d.getTime())?String(value):d.toLocaleDateString('en-GB');
  }
  function yes(value,choice){
    const a=String(value||'').toLowerCase(),b=String(choice||'').toLowerCase();
    return a===b || (choice==='✓'&&['yes','pass','satisfactory','true','✓'].includes(a));
  }
  function pdfText(value){
    return String(value??'')
      .replaceAll('✓','X')
      .replaceAll('✕','X')
      .replaceAll('Ω',' Ohms')
      .replaceAll('²','2')
      .replaceAll('Δ','delta')
      .replaceAll('·',' - ')
      .replace(/[–—]/g,'-');
  }
  function clip(doc,text,w,fontSize=7){
    doc.setFontSize(fontSize);
    const lines=doc.splitTextToSize(pdfText(text),Math.max(5,w));
    return lines;
  }
  function write(doc,text,x,y,w,opts={}){
    const size=opts.size||7,lh=opts.lineHeight||size*0.42+1.5;
    doc.setFont('helvetica',opts.bold?'bold':'normal');
    doc.setFontSize(size);
    doc.setTextColor(...(opts.color||INK));
    const lines=clip(doc,text,w,size).slice(0,opts.maxLines||99);
    lines.forEach((line,i)=>doc.text(line,x,y+i*lh,opts.align?{align:opts.align}:undefined));
    return y+Math.max(1,lines.length)*lh;
  }
  // Mixed-weight inline printing, wrapped within its designated PDF cell.
  // Write labels in bold and saved answers in normal weight without changing
  // certificate data or relying on fake bold spaces in a single AutoTable cell.
  function writeRuns(doc,runs,x,y,w,size=7.2,lineHeight=4.2,maxLines=3){
    let xx=x, yy=y, lines=1;
    const right=x+w;
    for(const run of runs){
      const src=pdfText(run.text??'');
      if(!src)continue;
      doc.setFont('helvetica',run.bold?'bold':'normal');
      doc.setFontSize(size);doc.setTextColor(...INK);
      const segments=[src];
      // Preserve a complete label as one PDF text run where it fits.
      if(doc.getTextWidth(src)>right-xx)segments.splice(0,1,...src.split(/(?<=\\s)/));
      for(let part of segments){
        if(!part)continue;
        let width=doc.getTextWidth(part);
        if(xx+width>right && xx>x+.01 && part.trim()){
          if(lines>=maxLines)return yy;
          xx=x;yy+=lineHeight;lines++;
        }
        if(xx===x&&!part.trim())continue;
        width=doc.getTextWidth(part);
        if(width>right-xx){
          const clipped=doc.splitTextToSize(part,Math.max(2,right-xx))[0]||'';
          part=clipped;width=doc.getTextWidth(part);
        }
        if(part){doc.text(part,xx,yy);xx+=width;}
      }
    }
    return yy;
  }
  function checkbox(doc,x,y,checked=false,label='',opts={}){
    const s=opts.size||3.2;
    doc.setDrawColor(...LINE);doc.setLineWidth(.18);doc.rect(x,y-s+0.2,s,s);
    if(checked){
      doc.setDrawColor(...BLUE);doc.setLineWidth(.55);
      doc.line(x+.55,y-1.0,x+1.25,y-.3);doc.line(x+1.25,y-.3,x+2.7,y-2.1);
      doc.setLineWidth(.18);
    }
    if(label) write(doc,label,x+s+1.4,y,opts.labelWidth||35,{size:opts.fontSize||6.6});
  }
  function dotted(doc,x1,y,x2){
    doc.setDrawColor(...LINE);doc.setLineWidth(.12);doc.setLineDashPattern([.45,.45],0);doc.line(x1,y,x2,y);doc.setLineDashPattern([],0);
  }
  function choiceLine(doc,label,choices,value,worksheet,x,y,w,opts={}){
    const labelW=opts.labelW||30;
    write(doc,label,x,y,labelW-1,{size:opts.size||6.1,bold:true,maxLines:2});
    let cx=x+labelW;
    const available=Math.max(20,w-labelW);
    const step=available/Math.max(1,choices.length);
    choices.forEach((choice,idx)=>{
      checkbox(doc,cx,y,!worksheet&&String(value||'')===String(choice),pdfText(choice),{
        size:opts.boxSize||3,
        fontSize:opts.optionSize||5.5,
        labelWidth:Math.max(10,step-4)
      });
      cx+=step;
    });
  }
  function pageFrame(doc,title,number,standard){
    const w=doc.internal.pageSize.getWidth(),h=doc.internal.pageSize.getHeight();
    // The owner's HP M281fdw has 5 mm non-printable margins on every side.
    // Keep the frame a fraction inside this limit, centred on the original
    // ISO A4 media box. Android must print the original vector PDF at 100%.
    const edge=5.3;
    doc.setDrawColor(...BLUE);doc.setLineWidth(.55);doc.rect(edge,edge,w-2*edge,h-2*edge);
    // Equal-width frame on all four edges; no asymmetric heavy left bar.
    // Proportional, left-aligned logo inside the blue frame: never stretch a raster.
    let brandX=10;
    if(doc.__sperinLogo){
      try{
        const logo=doc.__sperinLogo, p=doc.getImageProperties(logo.data);
        const maxW=20,maxH=8.1, scale=Math.min(maxW/p.width,maxH/p.height);
        const logoW=p.width*scale,logoH=p.height*scale;
        doc.addImage(logo.data,logo.format,9.0+(maxW-logoW)/2,5.7+(maxH-logoH)/2,logoW,logoH,undefined,'FAST');
        brandX=31.5;
      }catch(err){console.warn('Unable to embed customer report logo',err);}
    }
    doc.setFont('helvetica','bold');doc.setFontSize(9);doc.setTextColor(...NAVY);doc.text(BRAND.toUpperCase(),brandX,9.4);
    doc.setFont('helvetica','normal');doc.setFontSize(6);doc.setTextColor(...GREY);doc.text('ELECTRICAL CERTIFICATION',brandX,12.8);
    doc.setDrawColor(...BLUE);doc.setLineWidth(.25);doc.line(10,14,w-10,14);
    const reportOnly=/^(?:ELECTRICAL INSTALLATION CONDITION REPORT|CONDITION REPORT SCHEDULE OF INSPECTION|CONDITION REPORT -)/.test(String(title||''));
    const meta=(number?(reportOnly?'Report No.: ':'Certificate/Report No.: ')+number:'')+(standard?'   ·   '+standard:'');
    doc.setFont('helvetica','normal');doc.setFontSize(6.5);const metaWidth=doc.getTextWidth(meta);
    doc.setFont('helvetica','bold');doc.setFontSize(11);
    const titleWidth=Math.max(1,doc.getTextWidth(String(title||'')));
    const titleAvailable=Math.max(42,w-20-metaWidth-4);
    doc.setFontSize(Math.max(7.5,Math.min(11,11*titleAvailable/titleWidth)));
    doc.setTextColor(...INK);doc.text(String(title||''),10,20);
    doc.setFont('helvetica','normal');doc.setFontSize(6.5);doc.text(meta,w-10,20,{align:'right'});
    doc.setDrawColor(...LINE);doc.setLineWidth(.16);
    return 24;
  }
  function footer(doc,page,total){
    const w=doc.internal.pageSize.getWidth(),h=doc.internal.pageSize.getHeight();
    doc.setFont('helvetica','normal');doc.setFontSize(5.2);doc.setTextColor(...GREY);
    if(doc.__sperinWorksheet){
      doc.setTextColor(...BLUE);doc.setFont('helvetica','bold');doc.setFontSize(5.4);
      doc.text('MULTIPLE CHOICE: MARK ONE BOX WITH X. DO NOT CIRCLE OR CROSS OUT THE OTHER OPTIONS.',w/2,h-10,{align:'center'});
      if(doc.__sperinSheetId){
        doc.setFont('helvetica','normal');doc.setFontSize(4.6);doc.setTextColor(...GREY);
        doc.text('SPERIN SHEET '+doc.__sperinSheetId+' PAGE '+page,w-10,h-7,{align:'right'});
      }
    }
    // Footer stays within the printable edge but is legible on physical A4.
    doc.setFont(doc.__minorPdf?'minor-sans':'helvetica','bold');doc.setFontSize(7.2);doc.setTextColor(...NAVY);
    doc.text(BRAND+' - Page '+page+' of '+total,w/2,h-7.2,{align:'center'});
  }
  function box(doc,x,y,w,h,title,opts={}){
    doc.setDrawColor(...LINE);doc.setLineWidth(.16);doc.rect(x,y,w,h);
    let top=y;
    if(title){
      const hh=opts.titleH||7;
      doc.setFillColor(...(opts.titleFill||PALE));doc.rect(x,y,w,hh,'F');
      doc.setDrawColor(...LINE);doc.line(x,y+hh,x+w,y+hh);
      write(doc,String(title).toUpperCase(),x+2,y+4.8,w-4,{size:opts.titleSize||7.2,bold:true});
      top=y+hh;
    }
    return top;
  }
  function labelValue(doc,label,value,x,y,w,opts={}){
    const labelW=opts.labelW||Math.min(w*.42,48);
    if(doc.__editRegions&&opts.edit)doc.__editRegions.push({...opts.edit,page:doc.internal.getCurrentPageInfo().pageNumber,x:x+labelW,y:y-3,width:w-labelW,height:5});
    // On dense model-form rows, labels must not intrude into the saved answer.
    // Keep existing behaviour for other certificate layouts unless explicitly requested.
    if(opts.confineLabel){
      const fontSize=opts.size||6.4;
      doc.setFont('helvetica',opts.boldLabel===false?'normal':'bold');
      doc.setFontSize(fontSize);
      const full=pdfText(label);
      const available=Math.max(5,labelW-1);
      let displayLabel=full;
      if(doc.getTextWidth(full)>available){
        let sz=fontSize;
        while(sz>5.1 && doc.getTextWidth(full)>available){sz-=.2;doc.setFontSize(sz);}
        if(doc.getTextWidth(full)>available){
          while(displayLabel.length>3 && doc.getTextWidth(displayLabel+'...')>available)displayLabel=displayLabel.slice(0,-1);
          displayLabel=displayLabel.trimEnd()+'...';
        }
        write(doc,displayLabel,x,y,available,{size:sz,bold:opts.boldLabel!==false,maxLines:1});
      }else write(doc,displayLabel,x,y,available,{size:fontSize,bold:opts.boldLabel!==false,maxLines:1});
    }else write(doc,label,x,y,w,{size:opts.size||6.4,bold:opts.boldLabel!==false,maxLines:opts.maxLabelLines||2});
    if(opts.checkboxChoices){
      let cx=x+labelW;
      opts.checkboxChoices.forEach(c=>{
        checkbox(doc,cx,y,yes(value,c),c,{fontSize:opts.size||6.2,labelWidth:opts.choiceWidth||24});
        cx+=opts.choiceStep||32;
      });
      return;
    }
    const display=opts.date?fmtDate(value):String(value||'');
    if(display) write(doc,display,x+labelW,y,w-labelW,{size:opts.valueSize||6.5,maxLines:opts.maxLines||2,color:opts.valueColor||INK});
    else dotted(doc,x+labelW,y+.8,x+w-1);
  }
  function multilineValue(doc,label,value,x,y,w,h,opts={}){
    write(doc,label,x+1.5,y+4,w-3,{size:opts.labelSize||6.5,bold:true});
    if(value) write(doc,value,x+1.5,y+9,w-3,{size:opts.valueSize||6.4,lineHeight:3,maxLines:Math.max(1,Math.floor((h-10)/3))});
    else{
      for(let yy=y+11;yy<y+h-2;yy+=5)dotted(doc,x+2,yy,x+w-2);
    }
  }
  function brandOnlyPage(doc,title,number,standard,orientation='portrait'){
    if(doc.getNumberOfPages()===0) doc.addPage('a4',orientation);
    else doc.addPage('a4',orientation);
    return pageFrame(doc,title,number,standard);
  }
  function signatory(cert,role){
    const f=cert.fields||{};
    // The 'constructor' field must be an OWN user string, never Object.prototype.constructor.
    const constructorName=Object.hasOwn(f,'constructor')&&typeof f.constructor==='string'?f.constructor:'';
    const single=String(f.signatoryMode||'').startsWith('One person');
    if(single){
      return {
        name:f.singleSignatoryName||f.inspector||f.designer1||constructorName||'',
        company:f.singleSignatoryCompany||f.inspectorCompany||f.designerCompany||f.constructorCompany||'',
        address:f.singleSignatoryAddress||f.inspectorAddress||f.designerAddress||f.constructorAddress||'',
        postcode:f.singleSignatoryPostcode||f.inspectorPostcode||f.designerPostcode||f.constructorPostcode||'',
        phone:f.singleSignatoryPhone||f.inspectorPhone||f.designerPhone||f.constructorPhone||'',
        signature:f.singleSignatorySignature||f.inspectorSignature||f.designer1Signature||f.constructorSignature||'',
        date:f.singleSignatoryDate||f.inspectionDate||f.designer1Date||f.constructorDate||''
      };
    }
    if(role==='designer')return {name:f.designer1||'',company:f.designerCompany||'',address:f.designerAddress||'',postcode:f.designerPostcode||'',phone:f.designerPhone||'',signature:f.designer1Signature||'',date:f.designer1Date||''};
    if(role==='designer2')return {name:f.designer2||'',company:f.designer2Company||'',address:f.designer2Address||'',postcode:f.designer2Postcode||'',phone:f.designer2Phone||'',signature:f.designer2Signature||'',date:f.designer2Date||''};
    if(role==='constructor')return {name:constructorName,company:f.constructorCompany||'',address:f.constructorAddress||'',postcode:f.constructorPostcode||'',phone:f.constructorPhone||'',signature:f.constructorSignature||'',date:f.constructorDate||''};
    return {name:f.inspector||'',company:f.inspectorCompany||'',address:f.inspectorAddress||'',postcode:f.inspectorPostcode||'',phone:f.inspectorPhone||'',signature:f.inspectorSignature||'',date:f.inspectionDate||''};
  }
  function display(value,worksheet,keep=false){return worksheet&&!keep?'':String(value??'');}
  function safeRows(rows){return Array.isArray(rows)?rows:[];}
  function normaliseBoardRef(value){
    return String(value||'').trim().toUpperCase().replace(/[^A-Z0-9]/g,'');
  }
  function boardRows(cert){
    const source=safeRows(cert.tables?.boards);
    const boards=source.map((row,index)=>index===0?{
      ...row,
      location:row.location||cert.fields?.dbLocation||'',
      suppliedFrom:row.suppliedFrom||cert.fields?.suppliedFrom||'',
      spd:row.spd||cert.fields?.dbSpd||'',
      zdb:row.zdb||cert.fields?.zdb||'',
      ipf:row.ipf||cert.fields?.dbIpf||'',
      polarity:row.polarity||cert.fields?.dbPolarity||'',
      phaseSequence:row.phaseSequence||cert.fields?.phaseSequence||'',
      spdOperational:row.spdOperational||cert.fields?.spdOperational||''
    }:{...row});
    if(!boards.length && !cert.boardWorkflowVersion){
      boards.push({
        ref:cert.fields?.dbReference||'DB1',
        location:cert.fields?.dbLocation||'',
        suppliedFrom:cert.fields?.suppliedFrom||'',
        mainSwitch:cert.fields?.distributionOcpd||'',
        rcd:cert.fields?.dbRcd||'',
        spd:cert.fields?.dbSpd||'',
        zdb:cert.fields?.zdb||'',
        ipf:cert.fields?.dbIpf||''
      });
    }
    const known=new Set(boards.map(row=>normaliseBoardRef(row.ref)).filter(Boolean));
    const circuits=safeRows(cert.tables?.circuits),tests=safeRows(cert.tables?.tests);
    const total=Math.max(circuits.length,tests.length);
    for(let i=0;i<total;i++){
      const ref=String(circuits[i]?.boardRef||tests[i]?.boardRef||'').trim();
      const key=normaliseBoardRef(ref);
      if(ref&&key&&!known.has(key)){
        boards.push({ref,location:'',suppliedFrom:'',mainSwitch:'',rcd:'',spd:'',zdb:'',ipf:''});
        known.add(key);
      }
    }
    return boards;
  }
  function circuitsForBoard(cert,boardRef,includeUnassigned=false){
    const circuits=safeRows(cert.tables?.circuits),tests=safeRows(cert.tables?.tests);
    const list=[],target=normaliseBoardRef(boardRef||'DB1');
    const total=Math.max(circuits.length,tests.length);
    for(let i=0;i<total;i++){
      const detail=circuits[i]||{},test=tests[i]||{};
      const ref=detail.boardRef||test.boardRef||'';
      const key=normaliseBoardRef(ref);
      if(key===target||(includeUnassigned&&!key)){
        list.push({detail,test,index:i});
      }
    }
    return list.sort((a,b)=>String(a.detail.circuitNo??a.test.circuitNo??'').localeCompare(String(b.detail.circuitNo??b.test.circuitNo??''),undefined,{numeric:true}));
  }
  function wiringCode(value){
    const t=String(value||'').trim();
    const m=t.match(/^([A-HO])\b/i);if(m)return m[1].toUpperCase();
    if(/twin|thermoplastic insulated|sheathed/i.test(t))return 'A';
    return t;
  }
  function drawPageFooterAll(doc){
    const n=doc.getNumberOfPages();
    for(let i=1;i<=n;i++){doc.setPage(i);footer(doc,i,n);}
  }


  // Customer guidance is appended to the issued certificate, as required by the
  // Appendix 6 model forms. This is a fresh plain-English rendering, not an IET logo.
  function renderElectricalRecipientGuidance(doc,cert,schema){
    const pageTitle='ELECTRICAL INSTALLATION CERTIFICATE';
    const guidance=[
      'This certificate records the design, construction, inspection and testing of the new work described in Section B, subject to any departures stated in Section C.',
      'The original certificate and all schedules should be given to the installation owner, and a copy retained by the issuing contractor. Keep them securely for future inspection, maintenance or property transfer.',
      'For projects subject to the Construction (Design and Management) Regulations, retain the certificate and schedules with the project health and safety documentation.',
      'The recommended interval before further inspection is stated in Section D. Arrange inspection and testing by a skilled person competent in the work.',
      'This certificate covers a new installation, a new circuit, or an addition/alteration. It does not replace an Electrical Installation Condition Report for an assessment of an existing installation.',
      'The certificate is only complete with its schedule of inspections, schedule(s) of circuit details and schedule(s) of test results, and any listed continuation sheets or risk assessments.',
      'Test an RCD with a user test button every six months in accordance with the manufacturer’s instructions. If the device does not trip, seek competent advice.',
      'Test any AFDD with a manual test facility as instructed by the manufacturer, normally every six months; account for automatic self-tests where fitted.',
      'Inspect any SPD status indicator in accordance with the manufacturer’s information. If its indication is not satisfactory, obtain competent advice.',
      'For alternative or additional sources of supply, warning notices should be displayed at the origin, distribution board and relevant points of isolation.'
    ];
    doc.addPage('a4','landscape');
    const title=()=>pageFrame(doc,pageTitle,display(cert.number,false,true),schema.standard);
    title();
    const width=doc.internal.pageSize.getWidth()-20;
    doc.autoTable({
      startY:31,
      head:[[{content:'GUIDANCE FOR RECIPIENTS - APPEND TO THE CERTIFICATE',styles:{fontStyle:'bold',fillColor:PALE,textColor:INK}}]],
      body:guidance.map((g,i)=>[String(i+1)+'. '+g]),
      margin:{left:10,right:10,top:30,bottom:14},
      tableWidth:width,theme:'grid',rowPageBreak:'avoid',
      styles:{fontSize:8.7,cellPadding:3.1,minCellHeight:11,lineColor:LINE,lineWidth:.12,textColor:INK,overflow:'linebreak'},
      didDrawPage:title
    });
  }

  function renderEic(doc,cert,schema,opts){
    const worksheet=!!opts.worksheet,f=cert.fields||{};
    const frame=()=>pageFrame(doc,'ELECTRICAL INSTALLATION CERTIFICATE',display(cert.number,worksheet,true),schema.standard);
    doc.setPage(1);
    let y=frame();
    const W=doc.internal.pageSize.getWidth(),x=10,w=W-20;
    const addLandscapePage=()=>{doc.addPage('a4','landscape');y=frame();};

    const sectionTable=(title,body,columnStyles,extra={})=>{
      doc.autoTable({
        startY:y,
        head:[[{content:title,colSpan:extra.colSpan||Object.keys(columnStyles).length,styles:{fontStyle:'bold',fontSize:7.1,fillColor:PALE,textColor:INK}}]],
        body,
        margin:{left:x,right:10,top:27,bottom:14},
        tableWidth:w,
        theme:'grid',
        pageBreak:'avoid',
        rowPageBreak:'avoid',
        styles:{fontSize:5.9,cellPadding:.9,minCellHeight:5.5,lineColor:LINE,lineWidth:.12,textColor:INK,valign:'middle',overflow:'linebreak'},
        headStyles:{fillColor:PALE,textColor:INK,fontStyle:'bold',lineColor:LINE,lineWidth:.12},
        columnStyles,
        didDrawPage:()=>frame(),
        ...extra.auto
      });
      y=doc.lastAutoTable.finalY+2;
    };
    const pairRows=(rows)=>rows.map(([a,b,c,d])=>[
      {content:pdfText(a),styles:{fontStyle:'bold'}},worksheet?'':pdfText(b),
      {content:pdfText(c||''),styles:{fontStyle:'bold'}},worksheet?'':pdfText(d||'')
    ]);

    sectionTable('SECTION A: DETAILS OF THE CLIENT',[
      [{content:'Client / person ordering the work',styles:{fontStyle:'bold'}},display(f.clientName,worksheet)],
      [{content:'Client address',styles:{fontStyle:'bold'}},display(f.clientAddress,worksheet)],
      [{content:'Client postcode',styles:{fontStyle:'bold'}},display(f.clientPostcode,worksheet)]
    ],{0:{cellWidth:58},1:{cellWidth:w-58}},{colSpan:2});

    sectionTable('SECTION B: INSTALLATION DETAILS',[
      [{content:'Installation address',styles:{fontStyle:'bold'}},display(f.installationAddress,worksheet)],
      [{content:'Installation postcode',styles:{fontStyle:'bold'}},display(f.installationPostcode,worksheet)],
      [{content:'Description of installation',styles:{fontStyle:'bold'}},display(f.description,worksheet)],
      [{content:'Extent of installation covered by this Certificate',styles:{fontStyle:'bold'}},display(f.extent,worksheet)],
      [{content:'Type of work',styles:{fontStyle:'bold'}},display(f.workType,worksheet)]
    ],{0:{cellWidth:58},1:{cellWidth:w-58}},{colSpan:2});

    const d=signatory(cert,'designer'),c=signatory(cert,'constructor'),i=signatory(cert,'inspector');
    const amended=worksheet?'...............':(f.standardAmendedTo?fmtDate(f.standardAmendedTo):'...............');
    const declarationDesign='I/We certify that the design of the work described above has been carried out with reasonable skill and care, to the best of my/our knowledge and belief, in accordance with BS 7671:2018 amended to '+amended+' (date), except for the departures recorded below. Liability is limited to the work described in Section B.';
    const declarationConstruction='I certify that the construction of the work described above has been carried out with reasonable skill and care, to the best of my knowledge and belief, in accordance with BS 7671:2018 amended to '+amended+' (date), except for the departures recorded below. Liability is limited to the work described in Section B.';
    const declarationInspection='I certify that the inspection and testing of the work described above has been carried out with reasonable skill and care, to the best of my knowledge and belief, in accordance with BS 7671:2018 amended to '+amended+' (date), except for the departures recorded below. Liability is limited to the work described in Section B.';
    const sigCells=(party)=>[
      {content:'Signature\n'+display(party.signature,worksheet),styles:{fontStyle:'bold'}},
      {content:'Date\n'+(worksheet?'':fmtDate(party.date)),styles:{fontStyle:'bold'}},
      {content:'Name (IN BLOCK CAPITALS)\n'+display(party.name,worksheet),styles:{fontStyle:'bold'}}
    ];
    const cBody=[
      [{content:'FOR DESIGN',colSpan:3,styles:{fontStyle:'bold',fillColor:[248,250,253]}}],
      [{content:declarationDesign,colSpan:3}],
      [{content:'Details of departures from BS 7671',styles:{fontStyle:'bold'}},{content:display(f.designDepartures,worksheet),colSpan:2}],
      [{content:'Permitted exceptions / risk assessment',styles:{fontStyle:'bold'}},{content:display(f.permittedExceptions,worksheet),colSpan:2}],
      [{content:'Risk assessment attached',styles:{fontStyle:'bold'}},{content:display(f.riskAssessmentAttached,worksheet),colSpan:2}],
      sigCells(d),
      ...(worksheet||f.designer2||f.designer2Signature?[sigCells(signatory(cert,'designer2'))]:[]),
      [{content:'FOR CONSTRUCTION',colSpan:3,styles:{fontStyle:'bold',fillColor:[248,250,253]}}],
      [{content:declarationConstruction,colSpan:3}],
      [{content:'Details of departures from BS 7671',styles:{fontStyle:'bold'}},{content:display(f.constructionDepartures,worksheet),colSpan:2}],
      sigCells(c),
      [{content:'FOR INSPECTION AND TESTING',colSpan:3,styles:{fontStyle:'bold',fillColor:[248,250,253]}}],
      [{content:declarationInspection,colSpan:3}],
      [{content:'Details of departures from BS 7671',styles:{fontStyle:'bold'}},{content:display(f.inspectionDepartures,worksheet),colSpan:2}],
      sigCells(i)
    ];
    sectionTable('SECTION C: CERTIFICATION SIGNATORIES',cBody,{0:{cellWidth:92},1:{cellWidth:45},2:{cellWidth:w-137}},{colSpan:3});

    addLandscapePage();
    sectionTable('SECTION D: NEXT INSPECTION',[
      [{content:'Recommended interval before further inspection and testing',styles:{fontStyle:'bold'}},display(f.nextInspectionInterval,worksheet)]
    ],{0:{cellWidth:78},1:{cellWidth:w-78}},{colSpan:2});

    const parties=[['Designer (No 1)',d],...(worksheet||f.designer2||f.designer2Signature?[['Designer (No 2)',signatory(cert,'designer2')]]:[]),['Constructor',c],['Inspector',i]];
    sectionTable('SECTION E: PARTICULARS OF SIGNATORIES IN SECTION C',
      parties.map(([role,p])=>[
        {content:role,styles:{fontStyle:'bold'}},
        display(p.name,worksheet),
        display(p.company,worksheet),
        display(p.address,worksheet),
        display(p.postcode,worksheet),
        display(p.phone,worksheet)
      ]),
      {0:{cellWidth:27},1:{cellWidth:42},2:{cellWidth:42},3:{cellWidth:96},4:{cellWidth:25},5:{cellWidth:45}},
      {colSpan:6,auto:{head:[[{content:'SECTION E: PARTICULARS OF SIGNATORIES IN SECTION C',colSpan:6,styles:{fontStyle:'bold',fontSize:7.1,fillColor:PALE,textColor:INK}}],
                         ['Role','Name','For/on behalf of','Address','Postcode','Tel.']]}}
    );

    sectionTable('SECTION F: SUPPLY CHARACTERISTICS AND EARTHING ARRANGEMENTS',pairRows([
      ['Earthing arrangement',f.earthingArrangement,'Supply',f.supplyACDC],
      ['Number/type of live conductors',f.liveConductors,'Nominal voltage U/U0 (V)',f.nominalVoltage],
      ['Nominal frequency (Hz)',f.frequency,'Prospective fault current Ipf (kA)',f.ipf],
      ['External earth fault loop impedance Ze (Ohms)',f.ze,'Supply protective device BS (EN)',f.supplyDeviceBs],
      ['Supply protective device type',f.supplyDeviceType,'Rated current (A)',f.supplyDeviceRating],
      ['Breaking capacity (kA)',f.supplyBreakingCapacity,'Supply polarity confirmed',f.supplyPolarity],
      ['Consumer’s intake equipment condition (visual only)',f.intakeCondition,'Other sources of supply',f.otherSources],
      ['Additional supply continuation sheet reference',f.otherSourcesRef,'',null]
    ]),{0:{cellWidth:47},1:{cellWidth:(w-94)/2},2:{cellWidth:47},3:{cellWidth:(w-94)/2}},{colSpan:4});

    sectionTable('SECTION G: PARTICULARS OF INSTALLATION REFERRED TO IN THE CERTIFICATE',pairRows([
      ['Means of earthing',f.meansOfEarthing,'Maximum demand',[f.maximumDemand,f.maximumDemandUnit].filter(Boolean).join(' ')],
      ['Earth electrode type',f.earthElectrodeType,'Earth electrode location',f.earthElectrodeLocation],
      ['RA/Ze (Ohms)',[f.earthElectrodeMeasurementType,f.earthElectrodeResistance].filter(Boolean).join(' '),'Earthing conductor material',f.earthingConductorMaterial],
      ['Earthing conductor csa mm2',f.earthingConductorCsa,'Earthing continuity verified',f.earthingContinuity],
      ['Bonding conductor material',f.bondingMaterial,'Bonding conductor csa mm2',f.bondingCsa],
      ['Bonding continuity verified',f.bondingContinuity,'Main protective bonding to',[f.bondingTo,f.bondingToOtherDetail?'Other: '+f.bondingToOtherDetail:''].filter(Boolean).join(' / ')],
      ['Main switch location',f.mainSwitchLocation,'Main switch BS (EN)',f.mainSwitchBs],
      ['Main switch poles / current / voltage',[f.mainSwitchPoles&&f.mainSwitchPoles+' pole',f.mainSwitchCurrent&&f.mainSwitchCurrent+' A',f.mainSwitchVoltage&&f.mainSwitchVoltage+' V'].filter(Boolean).join(' / '),'Main switch OCPD type/setting',[f.mainSwitchDeviceType,f.mainSwitchDeviceType==='Other'&&f.mainSwitchDeviceOther?'('+f.mainSwitchDeviceOther+')':''].filter(Boolean).join(' ')],
      ['Main switch breaking capacity (kA)',f.mainSwitchBreaking,'Main RCD type / mA / delay',[f.mainRcdType,f.mainRcdType==='Other'&&f.mainRcdOther?'('+f.mainRcdOther+')':'',f.mainRcdIdn&&f.mainRcdIdn+' mA',f.mainRcdDelay&&f.mainRcdDelay+' ms'].filter(Boolean).join(' / ')],
      ['Main switch OCPD rating/setting (A)',f.mainSwitchDeviceSetting,'Main RCD measured operating time (ms)',f.mainRcdTime],
      ['Main RCD breaking capacity (kA)',f.mainRcdBreaking,'Protective device settings attachment (where applicable)',f.protectiveDeviceSettingsRef]
    ]),{0:{cellWidth:47},1:{cellWidth:(w-94)/2},2:{cellWidth:47},3:{cellWidth:(w-94)/2}},{colSpan:4});

    addLandscapePage();
    const inspectionRows=safeRows(cert.tables?.eicInspection);
    const outcomeText=(value)=>{
      const raw=String(value||'').trim();
      if(worksheet)return '';
      if(yes(raw,'✓')||['yes','pass','satisfactory','true'].includes(raw.toLowerCase()))return '';
      if(/^n\/?a$/i.test(raw)||/^not applicable$/i.test(raw))return 'N/A';
      if(raw==='✕'||/^no$|^fail$/i.test(raw))return 'NOT SAT.';
      return pdfText(raw);
    };
    doc.autoTable({
      startY:y,
      head:[
        [{content:'SECTION H: SCHEDULE OF INSPECTIONS',colSpan:3,styles:{fontStyle:'bold',fontSize:7.1,fillColor:PALE,textColor:INK}}],
        ['Item No.','Description','Outcome']
      ],
      body:inspectionRows.map(r=>[pdfText(r.item||''),pdfText(r.description||''),outcomeText(r.outcome)]),
      margin:{left:x,right:10,top:27,bottom:14},
      tableWidth:w,
      theme:'grid',
      rowPageBreak:'avoid',
      styles:{fontSize:5.8,cellPadding:1.05,minCellHeight:6.4,lineColor:LINE,lineWidth:.12,textColor:INK,valign:'middle'},
      headStyles:{fillColor:[255,255,255],textColor:INK,fontStyle:'bold',lineColor:LINE,lineWidth:.12},
      columnStyles:{0:{cellWidth:18},1:{cellWidth:w-43},2:{cellWidth:25,halign:'center'}},
      didDrawPage:()=>frame(),
      didDrawCell:(data)=>{
        if(worksheet||data.section!=='body'||data.column.index!==2)return;
        const raw=String(inspectionRows[data.row.index]?.outcome||'').trim();
        if(!(yes(raw,'✓')||['yes','pass','satisfactory','true'].includes(raw.toLowerCase())))return;
        const cell=data.cell,s=3.4,cx=cell.x+cell.width/2-s/2,cy=cell.y+cell.height/2+s/2;
        doc.setDrawColor(...LINE);doc.setLineWidth(.18);doc.rect(cx,cy-s,s,s);
        doc.setDrawColor(...BLUE);doc.setLineWidth(.55);
        doc.line(cx+.55,cy-1.0,cx+1.25,cy-.3);
        doc.line(cx+1.25,cy-.3,cx+2.75,cy-2.15);
        doc.setLineWidth(.18);
      }
    });
    y=doc.lastAutoTable.finalY+3;

    sectionTable('SECTION I: COMMENTS ON EXISTING INSTALLATION',[
      [{content:'Comments',styles:{fontStyle:'bold'}},display(f.existingComments,worksheet)]
    ],{0:{cellWidth:35},1:{cellWidth:w-35}},{colSpan:2});

    const boards=boardRows(cert);
    const scheduleSets=boards.reduce((count,b,bi)=>count+Math.max(1,Math.ceil(circuitsForBoard(cert,b.ref,bi===0).length/8)),0);
    sectionTable('SECTION J: SCHEDULES',[
      [{content:'Continuation sheet(s) / Section(s)',styles:{fontStyle:'bold'}},[display(f.continuationSheets,worksheet),display(f.continuationSheetSections,worksheet)].filter(Boolean).join(' / ')],
      [{content:'Schedule(s) of Inspection',styles:{fontStyle:'bold'}},worksheet?'':'1'],
      [{content:'Schedule(s) of Circuit Details / Test Results',styles:{fontStyle:'bold'}},worksheet?'':String(Math.max(1,scheduleSets))],
      [{content:'Statement',styles:{fontStyle:'bold'}},'The schedules and continuation sheets listed form part of this certificate.']
    ],{0:{cellWidth:78},1:{cellWidth:w-78}},{colSpan:2});

    renderCircuitSchedules(doc,cert,schema,opts);
    renderElectricalRecipientGuidance(doc,cert,schema);
  }

  // The Minor Works model is a measured grid. Labels, values and ticks each
  // own a cell; no text is truncated to force it into an A4 page.
  function renderMinor(doc,cert,schema,opts){
    const worksheet=!!opts.worksheet,f=cert.fields||{},x=11;
    const w=doc.internal.pageSize.getWidth()-2*x,bottom=282;
    const grid=[210,222,235], pad=1.5, lh=3.35;
    const font='minor-sans', fieldSize=7.5, fieldGap=2.2;
    const captionText=(text)=>text.endsWith(':')?text:text+':';
    const field=(label,key,extra={})=>({label,key,...extra});
    const data=(key)=>worksheet?'':f[key]??'';
    const dated=(label,key,extra={})=>field(label,key,{value:fmtDate(data(key)),...extra});
    const label=(text)=>({note:text});
    const paint=(size,weight='normal',color=INK)=>{
      doc.setFont(font,weight);doc.setFontSize(size);doc.setTextColor(...color);
    };
    const wrap=(value,width,size,weight='normal')=>{
      paint(size,weight);
      const out=[];
      // Explicit line breaks are meaningful for addresses. Split overlong
      // unbroken strings by code point rather than dropping the overflow.
      for(const paragraph of String(value??'').replace(/\r\n?/g,'\n').split('\n')){
        let run='';
        for(const token of paragraph.match(/[^ \t]+|[ \t]+/gu)||[]){
          if(/^[ \t]+$/.test(token)){if(run)run+=' ';continue;}
          if(doc.getTextWidth(run+token)<=width){run+=token;continue;}
          if(run.trimEnd()){out.push(run.trimEnd());run='';}
          if(doc.getTextWidth(token)<=width){run=token;continue;}
          for(const ch of token){
            if(run&&doc.getTextWidth(run+ch)>width){out.push(run);run='';}
            run+=ch;
          }
        }
        out.push(run.trimEnd());
      }
      return out;
    };
    const lines=(items,left,top,size,weight='normal',color=INK,leading=lh,right=false)=>{
      paint(size,weight,color);
      items.forEach((text,i)=>{if(text)doc.text(text,left,top+i*leading,{align:right?'right':'left'});});
    };
    const check=(cx,cy,checked)=>{
      doc.setDrawColor(...GREY);doc.setLineWidth(.18);doc.roundedRect(cx,cy,2.35,2.35,.25,.25);
      if(checked){
        doc.setDrawColor(...BLUE);doc.setLineWidth(.36);
        doc.line(cx+.42,cy+1.16,cx+.96,cy+1.76);
        doc.line(cx+.96,cy+1.76,cx+1.98,cy+.57);
      }
    };
    if(!window.SperinMinorPdfFont)throw new Error('Minor Works PDF font unavailable');
    window.SperinMinorPdfFont(doc);
    doc.__minorPdf=true;
    const markLine=(x1,y,x2)=>{
      doc.setDrawColor(...grid);doc.setLineWidth(.2);doc.line(x1,y,x2,y);
    };
    const mainTitle='MINOR ELECTRICAL INSTALLATION WORKS CERTIFICATE';
    const ref=worksheet?'':String(cert.number||f.certificateNo||'');
    const frame=(withScope=false)=>{
      const pw=doc.internal.pageSize.getWidth(),ph=doc.internal.pageSize.getHeight();
      doc.setDrawColor(...BLUE);doc.setLineWidth(.38);doc.rect(6,6,pw-12,ph-12);
      let brandX=x;
      if(doc.__sperinLogo){
        const logo=doc.__sperinLogo,p=doc.getImageProperties(logo.data);
        const ratio=Math.min(14/p.width,9/p.height),lw=p.width*ratio,hh=p.height*ratio;
        doc.addImage(logo.data,logo.format,x+(14-lw)/2,9+(9-hh)/2,lw,hh,undefined,'FAST');
        brandX=x+17;
      }
      lines(wrap(BRAND.toUpperCase(),w-(brandX-x)-1,10.5,'bold'),brandX,13.6,10.5,'bold',NAVY);
      lines(['ELECTRICAL CERTIFICATION'],brandX,17.5,6.5,'bold',GREY);
      doc.setDrawColor(...BLUE);doc.setLineWidth(.42);doc.line(x,19.5,x+w,19.5);
      lines(wrap(mainTitle,w,13.5,'bold'),x,25.7,13.5,'bold',NAVY);
      const ml=wrap('Certificate No.:',25,fieldSize,'bold');
      const rv=wrap(ref,98,fieldSize);
      lines(ml,x,31,fieldSize,'bold');
      lines(rv,x+25,31,fieldSize);
      if(!ref) markLine(x+25,31.7,x+95);
      lines([schema.standard],x+w,31,8.3,'bold',NAVY,lh,true);
      let next=33+Math.max(1,rv.length)*lh;
      if(withScope){
        const notice=wrap('For minor works on an existing circuit only. Not for the provision of a new circuit.',w,7.8);
        lines(notice,x,next,7.8,'normal',GREY);
        next+=notice.length*lh;
      }
      return next;
    };
    doc.setPage(1);
    let y=frame(true), sectionTitle='';
    const titleHeight=(title)=>3.35*(wrap(title,w-5,8.1,'bold').length)+2.2;
    const heading=(title)=>{
      const l=wrap(title,w-5,8.1,'bold'),h=titleHeight(title);
      doc.setFillColor(...PALE);doc.rect(x,y,w,h,'F');
      lines(l,x+2,y+3.7,8.1,'bold',NAVY);
      y+=h;
    };
    const newPage=(continued)=>{
      doc.addPage('a4','portrait');y=frame();
      if(continued)heading(sectionTitle+' (CONTINUED)');
    };
    const start=(title,firstRowHeight)=>{
      if(y+titleHeight(title)+firstRowHeight>bottom)newPage(false);
      heading(title);sectionTitle=title;
    };
    const prepCell=(entry,width)=>{
      if(entry.option){
        return {...entry,width,count:1};
      }
      if(entry.note!==undefined){
        const ns=entry.noteSize||7.2,nl=wrap(entry.note,width-2*pad,ns,entry.strong?'bold':'normal');
        return {...entry,width,ns,nl,count:nl.length};
      }
      const source=entry.value!==undefined?entry.value:data(entry.key);
      const value=String(source??'');
      const usable=width-2*pad;
      const caption=captionText(entry.label);
      paint(fieldSize,'bold');
      const ideal=doc.getTextWidth(caption)+fieldGap;
      const preferred=entry.lw?Math.max(entry.lw,Math.min(ideal,entry.lw+4)):ideal;
      const compact=entry.numeric||['circuitNo','ocpdType','rcdType','spdType'].includes(entry.key);
      const answerMin=entry.tick?9.5:compact?8.5:12;
      const lw=entry.stacked?usable:Math.min(usable-answerMin,preferred);
      const vw=entry.stacked?usable:usable-lw;
      const ll=wrap(caption,lw-(entry.stacked?0:fieldGap),fieldSize,'bold');
      const vl=wrap(value,vw-(entry.tick?3.9:0),fieldSize);
      const startAt=entry.stacked?ll.length:0;
      const count=Math.max(ll.length,startAt+vl.length,entry.minLines||0)+(entry.image?4:0);
      return {...entry,width,usable,lw,vw,ll,vl,startAt,count};
    };
    const row=(defs)=>{
      const fractions=defs.reduce((a,q)=>a+(q.fraction||1),0);
      const entries=defs.map(q=>prepCell(q,w*(q.fraction||1)/fractions));
      const total=Math.max(...entries.map(e=>e.count)), overhead=1.95;
      return {
        height:total*lh+overhead,
        draw(){
          for(let at=0;at<total;){
            let n=Math.floor((bottom-y-overhead+.0001)/lh);
            if(n<=0||(at===0&&n<Math.min(3,total))){
              newPage(true);n=Math.floor((bottom-y-overhead+.0001)/lh);
            }
            if(n<=0)throw new Error('Certificate header leaves no printable space for Minor Works data');
            let end=Math.min(total,at+n);
            for(const e of entries){
              if(e.image && end>e.count-4 && end<e.count)end=e.count-4;
            }
            if(end<=at){newPage(true);continue;}
            const h=(end-at)*lh+overhead;
            let cx=x;
            entries.forEach(e=>{
              doc.setDrawColor(...grid);doc.setLineWidth(.17);doc.rect(cx,y,e.width,h);
              const tx=cx+pad, ty=y+3.25;
              if(e.option&&at===0){
                check(tx,ty-2.24,e.checked);
                lines([e.option],tx+3.6,ty,fieldSize);
              }else if(e.option){
                // Options belong to the first fragment of their row.
              }else if(e.nl){
                lines(e.nl.slice(at,end),tx,ty,e.ns,e.strong?'bold':'normal',GREY);
              }else{
                lines(e.ll.slice(at,end),tx,ty,fieldSize,'bold');
                if(at>0&&!e.stacked&&e.lw>27&&at>=e.ll.length&&at<e.vl.length){
                  lines(wrap(captionText(e.label+' (cont.)'),e.lw-fieldGap,fieldSize,'bold').slice(0,end-at),tx,ty,fieldSize,'bold');
                }
                const vx=tx+(e.stacked?0:e.lw), right=tx+e.usable;
                for(let i=Math.max(at,e.startAt);i<Math.min(end,e.startAt+e.vl.length);i++){
                  const baseline=ty+(i-at)*lh;
                  if(e.tick&&i===e.startAt)check(vx,baseline-2.1,yes(e.vl[0],'Yes')||yes(e.vl[0],'✓'));
                  lines([e.vl[i]],e.numeric?right:(vx+(e.tick?3.9:0)),baseline,fieldSize,'normal',INK,lh,e.numeric);
                }
                if(e.image&&end>=e.count&&at<=e.count-4){
                  const p=doc.getImageProperties(e.image.data);
                  const scale=Math.min(e.vw/p.width,11.5/p.height);
                  const imageY=y+1.1+(e.count-4-at)*lh;
                  doc.addImage(e.image.data,e.image.format,vx,imageY,p.width*scale,p.height*scale,undefined,'FAST');
                }
                if(doc.__editRegions&&e.key&&at===0){
                  doc.__editRegions.push({scope:'field',key:e.key,page:doc.internal.getCurrentPageInfo().pageNumber,x:vx,y:y+e.startAt*lh,width:e.vw,height:Math.max(lh,h-e.startAt*lh)});
                }
              }
              cx+=e.width;
            });
            y+=h;at=end;
          }
        }
      };
    };
    const section=(title,defs)=>{
      const rows=defs.map(row);
      // A heading must be paired with at least the start of its first row.
      start(title,rows[0].height<=Math.floor((bottom-54)/lh)*lh?rows[0].height:14);
      rows.forEach(r=>r.draw());
      y+=2.35;
    };
    const joinAddress=()=>{
      const address=String(data('installationAddress')),postcode=String(data('installationPostcode')).trim();
      const compare=(str)=>str.toUpperCase().replace(/\s/g,'');
      return postcode&&!compare(address).endsWith(compare(postcode))?[address,postcode].filter(Boolean).join('\n'):address;
    };
    const earthingOptions=['TN-S','TN-C-S (PME)','TN-C-S (PNB)','TT','TN-C','IT'];
    const earthing=String(data('earthingArrangement'));
    const legacyBonding=String(data('bondingPresent'));
    const legacyTokens=new Set(legacyBonding.toLowerCase().split(/[,;/&+\n]|\band\b/).map(s=>s.trim()));
    const bonding=(name,key,aliases=[])=>field(name,key,{tick:true,value:data(key)||([name,...aliases].some(a=>legacyTokens.has(a.toLowerCase()))?'Yes':'')});
    const bondOther=data('bondingOtherDetail')||(!data('bondingOther')?legacyBonding:'');
    const imageData=(src)=>{
      const data=String(src??'');
      const m=/^data:image\/(png|jpeg);base64,/i.exec(data);
      return m?{data,format:m[1].toUpperCase()}:null;
    };
    const fieldSignature=data('signature');
    const savedImage=imageData(fieldSignature);
    const approvedImage=!worksheet&&cert.signatureApprovedAt?imageData(opts.settings.reportSignature):null;
    const declarationAmendment=dated('BS 7671 amended to (date)','declarationAmendedTo',{
      value:fmtDate(data('declarationAmendedTo')||data('standardAmendedTo')),fraction:1.02
    });
    const n=(caption,key,extra={})=>field(caption,key,{numeric:true,...extra});
    section('SECTION A: DESCRIPTION OF THE MINOR WORKS',[
      [field('Details of the client','clientName',{fraction:1.9}),dated('Date minor works completed','completionDate',{fraction:1,lw:44})],
      [field('Installation location/address','installationAddress',{value:joinAddress(),lw:44,minLines:2})],
      [field('Description of the minor works','description',{lw:49,minLines:2})],
      [field('Departures from BS 7671 (Regs 120.3, 133.1.2, 133.1.3, 133.5)','departures',{fraction:1.8,lw:63}),dated('BS 7671 amended to (date)','standardAmendedTo',{fraction:1})],
      [field('Permitted exceptions (Reg. 411.3.3)','permittedExceptions',{fraction:1.8,lw:64}),field('Risk assessment attached (where applicable)','riskAssessmentAttached',{fraction:1,tick:true,lw:38})],
      [field('Comments / defects in the existing installation (Reg. 644.1.2)','existingDefects',{lw:73,minLines:2})]
    ]);
    section('SECTION B: EARTHING AND BONDING ARRANGEMENTS (REG. 132.16)',[
      [field('System earthing arrangement','earthingArrangement',{value:earthingOptions.includes(earthing)?'':earthing,lw:46,fraction:2.82}),
        ...earthingOptions.map(name=>({option:name,checked:earthing===name,fraction:name.length>4?1.37:.68}))],
      [n('Earth fault loop impedance at the DB supplying the final circuit: Zdb (Ω)','zdb',{lw:118,fraction:2.6}),
       field('Adequate earthing conductor','earthingConductorAdequate',{tick:true,lw:46,fraction:1.25})],
      [{note:'Main protective bonding to:',strong:true,noteSize:fieldSize,fraction:1.45},{...bonding('Water','bondingWater'),fraction:.86},{...bonding('Gas','bondingGas'),fraction:.72},{...bonding('Oil','bondingOil'),fraction:.72},{...bonding('Structural steel','bondingSteel',['steel']),fraction:1.13},{...bonding('Other','bondingOther'),fraction:.8}],
      [field('Other (specify)','bondingOtherDetail',{value:bondOther,lw:29})]
    ]);
    section('SECTION C: CIRCUIT DETAILS',[
      [field('DB reference no.','dbReference',{fraction:.85}),field('DB location and type','dbLocationType',{fraction:2.15})],
      [field('Circuit no.','circuitNo',{fraction:.55}),field('Circuit description','circuitDescription',{fraction:1.75}),field('Reference method*','referenceMethod',{fraction:.8})],
      [n('Live conductor csa (mm²)','liveCsa',{fraction:1}),n('CPC csa (mm²)','cpcCsa',{fraction:.73}),label('* BS 7671 Appendix 4, Table 4A2.')],
      [n('Nominal U0 (V) – Zs check','nominalVoltage',{fraction:1}),n('Maximum permitted Zs (Ω) – verification aid','maxZs',{fraction:1.65})],
      [field('OCPD BS (EN)','ocpdBs',{fraction:1.32}),field('OCPD type','ocpdType',{fraction:.72}),n('OCPD rating (A)','ocpdRating',{fraction:.85}),n('Breaking capacity (kA)','breakingCapacity',{fraction:1.05})],
      [field('RCD BS (EN)','rcdBs',{fraction:1.14}),field('RCD type','rcdType',{fraction:.71}),n('Rating (A)','rcdRating',{fraction:.75}),n('RCD IΔn (mA)','rcdIdn',{fraction:.83}),n('Rated delay (ms)','rcdDelay',{fraction:1.03})],
      [field('AFDD BS (EN)','afddBs',{fraction:1.23}),n('AFDD rating (A)','afddRating',{fraction:.98}),field('SPD BS (EN)','spdBs',{fraction:1.3}),field('SPD type','spdType',{fraction:.63})]
    ]);
    section('SECTION D: TEST RESULTS FOR THE ALTERED OR EXTENDED CIRCUIT (WHERE RELEVANT AND PRACTICABLE)',[
      [{note:'Protective conductor continuity',strong:true,fraction:1.27},n('(R1 + R2) (Ω)','r1r2'),n('or R2 (Ω)','r2')],
      [{note:'Ring final conductor continuity',strong:true,fraction:1.27},n('r1–r1 (Ω)','ringR1',{fraction:.67}),n('rn–rn (Ω)','ringRn',{fraction:.67}),n('r2–r2 (Ω)','ringR2',{fraction:.66})],
      [{note:'Insulation resistance',strong:true,fraction:1.02},n('Test voltage (V)','irVoltage',{fraction:.75}),n('Live–Live (MΩ)','irLL',{fraction:.75}),n('Live–Earth (MΩ)','irLE',{fraction:.75})],
      [field('Polarity satisfactory','polarity',{fraction:.85}),n('Maximum measured earth fault loop impedance: Zs (Ω)','zs',{fraction:1.9,lw:82})],
      [n('RCD disconnection time at IΔn (ms)','rcdTime',{fraction:1.25}),field('RCD test button satisfactory','rcdButton',{fraction:1})],
      [field('AFDD test button satisfactory','afddButton',{fraction:1}),field('SPD functionality confirmed','spdFunction',{fraction:1})],
      [{note:'Not all AFDDs have a test button; not all SPDs have a visible status indication.',noteSize:6.9}]
    ]);
    section('SECTION E: DECLARATION',[
      [{note:'I certify that the work covered by this certificate does not impair the safety of the existing installation. It was designed, constructed, inspected and tested to BS 7671:2018 as amended to the date below. To the best of my knowledge and belief it complied at the time of inspection, except as detailed in Section A.',noteSize:7.45}],
      [declarationAmendment,field('Name','engineerName',{fraction:1.02}),field('For/on behalf of','forOnBehalfOf',{fraction:1})],
      [field('Address','address',{fraction:1.04,minLines:2}),field('Signature','signature',{value:savedImage?'':fieldSignature,image:savedImage||approvedImage,lw:22,fraction:1})],
      [field('Position','position',{fraction:1.04}),dated('Date','declarationDate',{fraction:1})]
    ]);

    newPage(false);
    const guidance=[
      ['What this certificate covers','This certificate records the design, construction, inspection and testing of the minor work in accordance with BS 7671, subject to any departures stated in Section A.'],
      ['One certificate for each circuit','Minor Works certificates are for work on an existing circuit. You should receive one for each existing circuit affected. Do not use this form for a new circuit, a replacement consumer unit or distribution board, or more extensive work requiring an Electrical Installation Certificate.'],
      ['Who keeps the original','The recipient should receive the original and the issuer should keep a duplicate. If you ordered the work but do not own the installation, pass the certificate or a copy to the owner.'],
      ['Signature and keeping the record','The signatory is authorised by the company carrying out the work. Keep the certificate safe, show it to anyone inspecting or working on the installation and pass it to the new owner if you leave.'],
      ['Periodic inspection','Arrange inspection at suitable intervals by a skilled person competent to carry it out.'],
      ['Residual current device (RCD)','Where an RCD has a button marked T or Test, press it every six months. The supply should switch off; reset the device to restore it. If it does not switch off, seek expert advice.'],
      ['Arc fault detection device (AFDD)','Press the manual test button every six months where fitted. If the device also tests itself automatically, take account of the manufacturer’s instructions for manual testing.'],
      ['Surge protective device (SPD)','Check the status indicator as the manufacturer directs. Seek expert advice if the indicator shows that the device is not working.'],
      ['Alternative or additional supplies','Warning notices should be at the origin or meter position, or at the consumer unit or distribution board if remote, and at every point of isolation of all sources.']
    ];
    y+=4;
    lines(['GUIDANCE FOR RECIPIENTS'],x,y,14.2,'bold',NAVY);
    y+=6.8;
    guidance.forEach(([name,body],i)=>{
      const gl=wrap(body,w-19,10.1), height=10+gl.length*4.55;
      doc.setFillColor(...PALE);doc.roundedRect(x,y,8,7,1,1,'F');
      lines([String(i+1)+'.'],x+1.75,y+4.9,9.2,'bold',BLUE);
      lines([name],x+12,y+4.1,10.1,'bold',NAVY);
      lines(gl,x+12,y+9.15,10.1,'normal',INK,4.55);
      markLine(x+12,y+height-1.2,x+w);
      y+=height;
    });
    const producerNotice=wrap(
      'This form may also be used when replacing an accessory or luminaire on an existing circuit. Carry out the appropriate inspection and testing whatever the extent of the work.',w-8,9.45);
    const noteHeight=12+producerNotice.length*4.35;
    if(y+4+noteHeight>bottom)throw new Error('Minor Works guidance does not fit the printable A4 page');
    doc.setFillColor(...PALE);doc.roundedRect(x,y+4,w,noteHeight,1,1,'F');
    lines(['For the person producing the certificate'],x+4,y+10.1,9.7,'bold',NAVY);
    lines(producerNotice,x+4,y+15,9.45,'normal',INK,4.35);
  }

  // v1.9.6: EICR uses LANDSCAPE A4 on every page. Do not mix portrait
  // declarations/inspection pages with landscape board and test schedules.
  // All values come from the same certificate fields consumed by Quick Entry.
  // IET BS 7671:2018+A4:2026 Appendix 6 EICR model:
  // Sections A-K, including the two distinct Section K classification groups.
  // The issued form never prints app-only metadata fields; underlying saved data is unchanged.
  function renderEicrLandscape(doc,cert,schema,opts){
    const worksheet=!!opts.worksheet,f=cert.fields||{},x=10,w=doc.internal.pageSize.getWidth()-20;
    const heading='ELECTRICAL INSTALLATION CONDITION REPORT';
    const frame=()=>pageFrame(doc,heading,display(cert.number,worksheet,true),schema.standard);
    doc.setPage(1);let y=frame();
    const titles={
      A:'SECTION A: DETAILS OF THE PERSON ORDERING THE REPORT',
      B:'SECTION B: REASON FOR PRODUCING THIS REPORT',
      C:'SECTION C: DETAILS OF THE INSTALLATION WHICH IS THE SUBJECT OF THIS REPORT',
      D:'SECTION D: EXTENT AND LIMITATIONS OF INSPECTION AND TESTING',
      E:'SECTION E: SUMMARY OF THE CONDITION OF THE INSTALLATION',
      F:'SECTION F: RECOMMENDATION FOR NEXT INSPECTION',
      G:'SECTION G: DECLARATION',
      H:'SECTION H: SCHEDULES AND CONTINUATION SHEET(S) ATTACHED',
      I:'SECTION I: SUPPLY CHARACTERISTICS AND EARTHING ARRANGEMENTS',
      J:'SECTION J: PARTICULARS OF INSTALLATION REFERRED TO IN THE CERTIFICATE'
    };
    const fieldsBySection={
      A:['clientName','clientAddress'],
      B:['reason','inspectionDates'],
      C:['occupier','installationAddress','premisesType','age','additionsEvidence','additionsAge','recordsAvailable','lastInspection'],
      D:['extentInspected','agreedLimitations','agreedWith','operationalLimitations','operationalLimitationsPage','standardAmendedTo'],
      E:['overallAssessment','generalCondition'],
      F:['nextInspectionDate','nextInspectionReason'],
      G:['inspectedBy','inspectorSignature','inspectorCompany','inspectorPosition','inspectorAddress','inspectorDate','authorisedBy','authoriserSignature','authoriserCompany','authoriserPosition','authoriserAddress','authoriserDate'],
      H:['continuationSheetCount','continuationSheetSections','inspectionSchedules','circuitSchedules'],
      I:['earthingArrangement','liveConductors','supplyACDC','nominalVoltage','frequency','ipf','ze','supplyDeviceBs','supplyDeviceType','supplyDeviceRating','supplyBreakingCapacity','supplyPolarity','otherSources'],
      J:['earthingDistributor','earthingElectrode','maximumDemand','earthElectrodeType','earthElectrodeLocation','earthElectrodeResistance','earthingConductorMaterial','earthingConductorCsa','earthingContinuity','bondingMaterial','bondingCsa','bondingContinuity','bondingToWater','bondingToGas','bondingToOil','bondingToSteel','bondingToLightning','bondingToOtherChecked','bondingToOther','mainSwitchLocation','mainSwitchBs','mainSwitchPoles','mainSwitchCurrent','mainSwitchVoltage','mainSwitchDeviceType','mainSwitchDeviceSetting','mainSwitchBreaking','mainRcdType','mainRcdIdn','mainRcdDelay','mainRcdTime','mainRcdBreaking']
    };
    const labels={
      clientName:'Name',clientAddress:'Address',inspectionDates:'Date(s) on which inspection and testing was carried out',
      installationAddress:'Address',premisesType:'Description of premises',
      age:'Estimated age of wiring system (years)',lastInspection:'Date of last inspection',
      extentInspected:'Details of parts inspected and tested',agreedLimitations:'Agreed limitations including reasons',
      overallAssessment:'Overall assessment (suitability for continued service)',
      nextInspectionDate:'Further inspection and testing before',nextInspectionReason:'Reasons for recommendation',
      inspectedBy:'Inspected and tested by (name)',authorisedBy:'Report authorised for issue by (name)',
      inspectorSignature:'Signature',inspectorCompany:'For/on behalf of',inspectorPosition:'Position',inspectorAddress:'Address',inspectorDate:'Date',
      authoriserSignature:'Signature',authoriserCompany:'For/on behalf of',authoriserPosition:'Position',authoriserAddress:'Address',authoriserDate:'Date',
      operationalLimitationsPage:'Operational limitations (see page no.)',continuationSheetCount:'Continuation sheet(s)',continuationSheetSections:'For Section(s)',inspectionSchedules:'Schedules of Inspection',circuitSchedules:'Schedules of Circuit Details and Test Results',
      supplyDeviceBs:'Supply protective device BS (EN)',supplyDeviceType:'Supply protective device type',
      supplyDeviceRating:'Supply protective device rated current (A)',supplyBreakingCapacity:'Supply device breaking capacity (kA)',
      earthingConductorCsa:'Earthing conductor csa (mm2)',bondingCsa:'Bonding conductor csa (mm2)',
      earthingDistributor:'Distributor’s facility',earthingElectrode:'Installation earth electrode',mainSwitchDeviceType:'Overcurrent device type',mainSwitchDeviceOther:'Other device type (specify)',mainSwitchDeviceSetting:'Device rating / setting (A)',
      bondingToWater:'To water installation pipes',bondingToGas:'To gas installation pipes',bondingToOil:'To oil installation pipes',bondingToSteel:'To structural steel',bondingToLightning:'To lightning protection system',bondingToOtherChecked:'To other',bondingToOther:'Specify other'
    };
    const notes={
      D:[
        'Unless agreed beforehand, concealed cables in trunking, conduits, under floors, in roof spaces, in the building fabric or underground have not been inspected.',
        'No checks for safety alerts, corrective actions or product recalls for equipment forming part of the installation have been made. Accessible roof-space electrical equipment should be inspected.',
        'The inspection and testing described in this report and its schedules was carried out in accordance with BS 7671:2018 as amended to the date shown above.'
      ],
      E:[
        'UNSATISFACTORY indicates C1 (danger present) and/or C2 (potentially dangerous), for which remedial action is urgent.',
        'C3 (improvement recommended) and FI (further investigation advised) are advisory and do not affect the overall assessment.'
      ],
      F:['Subject to any necessary remedial action being taken, the installation should be further inspected and tested before the recorded date.'],
      G:['The persons responsible for inspection and testing declare that, having exercised reasonable skill and care, this report, the observations and the attached schedules accurately assess the installation within the extent and limitations in Section D.'],
      H:['The schedules and continuation sheets listed form part of this document. This report is valid only when those schedules are attached.'],
      I:['Nominal voltage and frequency: by enquiry. Prospective fault current and external earth fault loop impedance: by enquiry or measurement.'],
      J:[]
    };
    const getPart=letter=>schema.sections.find(p=>p.type==='section'&&p.title.startsWith(letter+' ·'));
    const fresh=()=>{doc.addPage('a4','landscape');y=frame();};
    const writeSection=letter=>{
      if(y>181)fresh();
      const part=getPart(letter);
      const definitions=part?.fields||[];
      const keys=fieldsBySection[letter]||[];
      const rowBindings=[];
      const body=[];
      const format=(key,def)=>{
        if(worksheet)return '';
        if(key==='maximumDemand')return String(f.maximumDemand??'').trim()?display(f.maximumDemand,worksheet)+(String(f.maximumDemandUnit||'').trim()?' '+String(f.maximumDemandUnit).trim():''):'';
        if(key==='continuationSheetCount')return display(f.continuationSheetCount||f.continuationSheets,worksheet);
        if(key==='earthingDistributor')return Object.hasOwn(f,key)?(f[key]?'Yes':''):(['Distributor’s facility','Both'].includes(f.meansOfEarthing)?'Yes':'');
        if(key==='earthingElectrode')return Object.hasOwn(f,key)?(f[key]?'Yes':''):(['Installation earth electrode','Both'].includes(f.meansOfEarthing)?'Yes':'');
        // Section D of the IET model asks for the amendment DATE, while the
        // certificate heading retains the edition ID. Do not alter saved data.
        if(key==='standardAmendedTo'){
          const ref=String(f.standardAmendedTo||'').trim();
          if(/^BS\s*7671:2018\s*(?:\+\s*A4:2026|amendment\s*4\s*2026)$/i.test(ref))return '15/04/2026';
        }
        if(key==='premisesType')return display(f.premisesType,worksheet)+(String(f.premisesType||'')==='Other'&&f.premisesOther?' ('+display(f.premisesOther,worksheet)+')':'');
        if(key==='mainSwitchDeviceType')return display(f.mainSwitchDeviceType,worksheet)+(String(f.mainSwitchDeviceType||'')==='Other'&&f.mainSwitchDeviceOther?' ('+display(f.mainSwitchDeviceOther,worksheet)+')':'');
        if(key==='mainRcdType')return display(f.mainRcdType,worksheet)+(String(f.mainRcdType||'')==='Other'&&f.mainRcdOther?' ('+display(f.mainRcdOther,worksheet)+')':'');
        if(key==='earthElectrodeResistance'){
          const reading=String(f.earthElectrodeResistance??'').trim();
          const method=String(f.earthElectrodeMeasurementType||'').trim();
          return reading?(method&&method.toUpperCase()!=='N/A'?method+' = ':'')+reading:'';
        }
        const legacyBond=String(f.bondingTo||'').toLowerCase();
        const matchLegacy={bondingToWater:/water/,bondingToGas:/gas/,bondingToOil:/oil/,bondingToSteel:/steel/,bondingToLightning:/lightning/};
        if(matchLegacy[key])return Object.hasOwn(f,key)?(f[key]?'Yes':''):matchLegacy[key].test(legacyBond)?'Yes':'';
        if(key==='bondingToOtherChecked')return f.bondingToOtherChecked||f.bondingToOther?'Yes':legacyBond&&!/(water|gas|oil|steel|lightning)/.test(legacyBond)?'Yes':'';
        if(key==='bondingToOther')return f.bondingToOther||(legacyBond&&!/(water|gas|oil|steel|lightning)/.test(legacyBond)?f.bondingTo:'');
        const value=f[key];
        return def?.type==='date'?fmtDate(value):display(value,worksheet);
      };
      for(let i=0;i<keys.length;i+=2){
        const a=keys[i],b=keys[i+1];
        const da=definitions.find(q=>q.key===a),db=definitions.find(q=>q.key===b);
        body.push([
          {content:pdfText(labels[a]||da?.label||a),styles:{fontStyle:'bold'}},
          pdfText(worksheet?'':String(format(a,da)??'').trim()),
          {content:b?pdfText(labels[b]||db?.label||b):'',styles:{fontStyle:'bold'}},
          b?pdfText(worksheet?'':String(format(b,db)??'').trim()):''
        ]);
        rowBindings.push([a,b]);
      }
      for(const note of notes[letter]||[]){
        body.push([{content:pdfText(note),colSpan:4,styles:{fontStyle:'italic',fontSize:6.8}}]);
        rowBindings.push([]);
      }
      doc.autoTable({
        startY:y,head:[[{content:titles[letter],colSpan:4,styles:{fontStyle:'bold',fillColor:PALE,textColor:INK,fontSize:7.2}}]],
        body,margin:{left:x,right:10,top:27,bottom:14},tableWidth:w,
        // Let sections use the available A4 space instead of forcing entire
        // sections to a new sheet and leaving a large blank area.
        theme:'grid',rowPageBreak:'avoid',pageBreak:'auto',
        styles:{fontSize:7.1,cellPadding:.82,minCellHeight:5.9,lineColor:LINE,lineWidth:.12,textColor:INK,valign:'middle',overflow:'linebreak'},
        headStyles:{fillColor:PALE,textColor:INK,lineColor:LINE,lineWidth:.12},
        columnStyles:{0:{cellWidth:61},1:{cellWidth:78},2:{cellWidth:60},3:{cellWidth:w-199}},
        editResolve:(r,c)=>{
          if(c%2!==1)return [];
          const key=rowBindings[r]?.[(c-1)/2];
          if(!key)return [];
          return (key==='premisesType'?['premisesType','premisesOther']:key==='mainSwitchDeviceType'?['mainSwitchDeviceType','mainSwitchDeviceOther']:key==='mainRcdType'?['mainRcdType','mainRcdOther']:key==='earthElectrodeResistance'?['earthElectrodeMeasurementType','earthElectrodeResistance']:[key]).map(k=>({scope:'field',key:k}));
        },
        didDrawPage:()=>frame()
      });
      y=doc.lastAutoTable.finalY+2.2;
    };
    // Report layout contract: A-I on pages 1-2, J alone on page 3,
    // K begins on page 4; C1/C2 and C3/FI have separate sheets, then the schedules.
    ['A','B','C','D','E','F','G','H','I'].forEach(writeSection);
    if(doc.getNumberOfPages()>2)throw new Error('EICR A-I exceed pages 1-2; cannot silently displace Section J');
    // Fill out the two-page declaration without adding unrelated sections.
    while(doc.getNumberOfPages()<2)fresh();
    fresh();  // page 3, Section J only.
    writeSection('J');
    if(doc.getNumberOfPages()!==3)throw new Error('Section J exceeds its dedicated A4 page');
    fresh();  // page 4, Section K only.
    y=Math.max(y,32);
    const observations=(worksheet?[]:safeRows(cert.tables?.observations))
      .map((row,index)=>({row,index}))
      .filter(({row})=>String(row.observation||'').trim()||String(row.code||'').trim()||String(row.location||'').trim());
    write(doc,'SECTION K: OBSERVATIONS',x,y,w,{size:9.3,bold:true});y+=7;
    const observationsSelection=worksheet?'':String(f.remedialActionStatus|| (observations.length?'The following observations are made':''));
    checkbox(doc,x,y,observationsSelection==='No remedial action is required','No remedial action is required',{fontSize:7.3,labelWidth:95});
    checkbox(doc,x+111,y,observationsSelection==='The following observations are made','The following observations are made',{fontSize:7.3,labelWidth:130});
    if(doc.__editRegions)doc.__editRegions.push({scope:'field',key:'remedialActionStatus',page:doc.internal.getCurrentPageInfo().pageNumber,x,y:y-4,width:w,height:6});
    y+=7;
    const limitationsY=y;
    y=write(doc,'Referring to the attached inspection and test schedules, subject to Section D extent and limitations: '+(worksheet?'':String(f.limitationsReference||'').trim()),x,y,w,{size:7.2,maxLines:12,lineHeight:4.3})+3;
    if(doc.__editRegions)doc.__editRegions.push({scope:'field',key:'limitationsReference',page:doc.internal.getCurrentPageInfo().pageNumber,x,y:limitationsY-3,width:w,height:y-limitationsY+3});
    y=write(doc,'NOTE: Photographic and/or thermographic images can be attached to support observations made in this Section.',x,y,w,{size:7.0,lineHeight:4.1})+5;
    const firstObservationPage=doc.getCurrentPageInfo().pageNumber;
    for(const group of [
      {title:'C1 AND C2 OBSERVATIONS',codes:['C1','C2'],note:'C1: Danger present - immediate remedial action necessary. C2: Potentially dangerous - urgent remedial action necessary. These affect the overall assessment.'},
      {title:'C3 AND FI OBSERVATIONS',codes:['C3','FI'],note:'C3: Improvement recommended. FI: Further investigation advised. These are advisory and do not affect the overall assessment.'}
    ]){
      if(group.codes.includes('FI')){
        fresh();y=Math.max(y,32);
        write(doc,'SECTION K: OBSERVATIONS (CONTINUED)',x,y,w,{size:9.3,bold:true});y+=7;
      }else if(y>126){fresh();y=Math.max(y,32);}
      const selected=observations.filter(({row})=>group.codes.includes(String(row.code||'').trim()) || (group.codes.includes('FI')&&!['C1','C2','C3','FI'].includes(String(row.code||'').trim())));
      // Keep enough ruled space for handwriting on a blank report. Empty rows
      // must never be assigned fabricated observation numbers or outcomes.
      const observationRows=selected.map(({row})=>[
        pdfText(String(row.item||'').trim()),
        pdfText([String(row.observation||'').trim(),row.location?'Location: '+row.location:'',row.scheduleRef?'Schedule ref: '+row.scheduleRef:''].filter(Boolean).join(' | ')),
        pdfText(String(row.code||'').trim())
      ]);
      while(observationRows.length<(selected.length?3:6))observationRows.push(['','','']);
      doc.autoTable({
        startY:y,
        head:[[{content:group.title,colSpan:3,styles:{fontStyle:'bold',fillColor:PALE}}],
              ['Item No.','Observation(s), including schedule reference(s) where relevant','Classification code']],
        // Match the Appendix 6 Section K three-column structure; legacy
        // locations remain in the observation narrative and stored record.
        body:observationRows.concat([[{content:group.note,colSpan:3,styles:{fontStyle:'italic',fontSize:7.0,minCellHeight:9}}]]),
        // Reserve the lower strip for the outcomes legend on Section K, page 4.
        // AutoTable must never flow into this strip.
        margin:{left:x,right:10,top:32,bottom:40},tableWidth:w,theme:'grid',rowPageBreak:'avoid',pageBreak:'auto',
        styles:{fontSize:7.3,cellPadding:1.35,minCellHeight:8.3,lineColor:LINE,lineWidth:.12,textColor:INK,overflow:'linebreak'},
        headStyles:{fillColor:PALE,textColor:INK,lineColor:LINE,lineWidth:.12},
        columnStyles:{0:{cellWidth:27},1:{cellWidth:w-68},2:{cellWidth:41}},
        editResolve:(r,c)=>{
          const index=selected[r]?.index;
          if(index===undefined)return [];
          if(c===0)return [{scope:'table',kind:'observations',index,key:'item'}];
          if(c===1)return [{scope:'table',kind:'observations',index,key:'observation'}];
          if(c===2)return [{scope:'table',kind:'observations',index,key:'code'}];
          return [];
        },
        didDrawPage:()=>frame()
      });
      y=doc.lastAutoTable.finalY+6;
    }
    // Give each Section K sheet its own legend; no inspection schedule carries it.
    const lastObservationPage=doc.getNumberOfPages();
    const legendY=182;
    const outcomeLegend='Outcomes: Acceptable condition = Tick; Unacceptable = C1 or C2; Improvement = C3; Further investigation = FI; Not verified = N/V; Limitation = LIM; Not applicable = N/A.';
    for(let p=firstObservationPage;p<=lastObservationPage;p++){
      doc.setPage(p);
      write(doc,outcomeLegend,x,legendY,w,{size:7.4,maxLines:2,lineHeight:4.4});
      write(doc,'C1, C2, C3 and FI coded inspection items are to be recorded in Section K.',x,190,w,{size:7.4,maxLines:2});
    }
    doc.setPage(lastObservationPage);
    renderEicrInspectionLandscape(doc,cert,schema,opts);
    renderCircuitSchedules(doc,cert,schema,opts);
    renderEicrRecipientGuidance(doc,cert,schema);
  }
  function renderEicrInspectionLandscape(doc,cert,schema,opts){
    const worksheet=!!opts.worksheet,rows=safeRows(cert.tables?.eicrInspection),x=10,w=277;
    const canonicalRows=schema.sections?.find(part=>part.type==='table'&&part.key==='eicrInspection')?.defaultRows||[];
    const canonicalDescription=new Map(canonicalRows.map(row=>[String(row.item||''),String(row.description||'')]));
    doc.addPage('a4','landscape');
    const title='CONDITION REPORT SCHEDULE OF INSPECTION FOR RESIDENTIAL AND SIMILAR PREMISES WITH UP TO 100 A SUPPLY';
    const drawPage=()=>pageFrame(doc,'CONDITION REPORT SCHEDULE OF INSPECTION',display(cert.number,worksheet,true),schema.standard);
    drawPage();
    // Outcome codes and Section K recording note are on page 4.
    const sections={
      '1':'INTAKE EQUIPMENT (VISUAL INSPECTION ONLY)',
      '2':'PRESENCE OF ADEQUATE ARRANGEMENTS FOR OTHER SOURCES SUCH AS MICROGENERATORS',
      '3':'EARTHING / BONDING ARRANGEMENTS',
      '4':'CONSUMER UNIT(S) / DISTRIBUTION BOARD(S)',
      '5':'DISTRIBUTION / FINAL CIRCUITS',
      '6':'LOCATION(S) CONTAINING A BATH OR SHOWER',
      '7':'OTHER PART 7 SPECIAL INSTALLATIONS OR LOCATIONS',
      '8':'PROSUMER’S LOW VOLTAGE ELECTRICAL INSTALLATION(S)'
    };
    const body=[],rowMap=[];
    const intakeRows=[
      ['intakeServiceCable','Service cable'],
      ['intakeServiceHead','Service head'],
      ['intakeEarthingArrangement','Earthing arrangement'],
      ['intakeMeterTails','Meter tails'],
      ['intakeMeteringEquipment','Metering equipment'],
      ['intakeMeansOfIsolation','Means of isolation (where present)']
    ];
    let lastGroup='';
    rows.forEach((r,index)=>{
      const group=String(r.item||'').split('.')[0];
      if(sections[group]&&group!==lastGroup&&!(group==='2'&&String(r.item||'')==='2.0')){
        body.push([{content:group+'.0',styles:{fontStyle:'bold'}},{content:sections[group],styles:{fontStyle:'bold'}},{content:''}]);
        rowMap.push(-1);lastGroup=group;
      }
      const isIntake=String(r.item||'')==='1.1';
      body.push([pdfText(r.item||''),pdfText(isIntake?'Distributor/supplier intake equipment':canonicalDescription.get(String(r.item||''))||r.description||''),isIntake||worksheet||String(r.outcome||'').trim()==='✓'?'':pdfText(String(r.outcome||'').trim())]);
      rowMap.push(index);
      if(isIntake){
        intakeRows.forEach(([key,description],subIndex)=>{
          const raw=String(cert.fields?.[key]||'').trim();
          body.push(['',pdfText('– '+description),worksheet||raw==='✓'?'':pdfText(raw)]);
          rowMap.push(-3-subIndex);
        });
        body.push(['','NOTE: Distributor intake equipment should be visually assessed; report concerns in Section K as appropriate.','']);
        rowMap.push(-9);
        body.push(['','NOTE: Where dangerous intake conditions are identified, inform the person ordering the inspection.','']);
        rowMap.push(-10);
        const notification=String(cert.fields?.intakeNotified||'');
        body.push(['', 'Person ordering inspection notified of dangerous or potentially dangerous situations', worksheet?'':notification]);
        rowMap.push(-2);
      }
    });
    doc.autoTable({
      startY:30,
      head:[[{content:title,colSpan:3,styles:{fontStyle:'bold',fontSize:8.2}}],
            ['Item No.','Description','Outcome']],
      body,
      margin:{left:x,right:10,top:29,bottom:20},tableWidth:w,theme:'grid',rowPageBreak:'avoid',
      styles:{fontSize:7.2,cellPadding:1.0,minCellHeight:6.8,lineColor:LINE,lineWidth:.12,textColor:INK,valign:'middle'},
      headStyles:{fillColor:[255,255,255],textColor:INK,lineColor:LINE,lineWidth:.12},
      columnStyles:{0:{cellWidth:19},1:{cellWidth:w-47},2:{cellWidth:28,halign:'center'}},
      editResolve:(r,c)=>{
        const row=rowMap[r];
        if(row===-2)return c===2?[{scope:'field',key:'intakeNotified'}]:[];
        if(row<=-3&&row>=-8)return c===2?[{scope:'field',key:intakeRows[-3-row][0]}]:[];
        return row>=0?[{scope:'table',kind:'eicrInspection',index:row,key:['item','description','outcome'][c]}]:[];
      },
      didDrawPage:drawPage,
      didDrawCell:data=>{
        if(worksheet||data.section!=='body'||data.column.index!==2)return;
        const i=rowMap[data.row.index];
        const outcome=i<=-3&&i>=-8?cert.fields?.[intakeRows[-3-i][0]]:i>=0?rows[i]?.outcome:'';
        if(i===undefined||(i>=0&&String(rows[i]?.item||'')==='1.1')||String(outcome||'').trim()!=='✓')return;
        // Free-standing blue check: no surrounding square.
        const cell=data.cell,cx=cell.x+cell.width/2,cy=cell.y+cell.height/2;
        doc.setDrawColor(...BLUE);doc.setLineWidth(.65);
        doc.line(cx-2,cy,cx-.6,cy+1.5);
        doc.line(cx-.6,cy+1.5,cx+2.6,cy-2);
        doc.setLineWidth(.18);
      }
    });
    // Reserve the bottom strip for the inspector sign-off. Never generate
    // a nearly blank additional sheet containing only this line.
    const f=cert.fields||{};
    write(doc,'Inspected and tested by: '+display(f.inspectedBy,worksheet)+'     Signature: '+display(f.inspectorSignature,worksheet)+'     Date: '+(worksheet?'':fmtDate(f.inspectorDate)),x,195,w,{size:8.0,bold:true});
  }
  // The IET's Amendment 4 model specifies guidance for recipients to be
  // appended to the issued EICR. Do not append internal inspector notes.
  function renderEicrRecipientGuidance(doc,cert,schema){
    const title='CONDITION REPORT - GUIDANCE FOR RECIPIENTS';
    const frame=()=>pageFrame(doc,title,String(cert.number||''),schema.standard);
    const guidance=[
      'The purpose of this Report is to confirm, so far as reasonably practicable, whether the electrical installation is in a satisfactory condition for continued service at the date of inspection and testing (see Section E). The Report should identify any damage, deterioration, defects, dangerous conditions and/or non-compliances with the requirements of BS 7671, which might give rise to danger (see Section K).',
      'This Report is only valid if accompanied by the Schedule(s) of Inspections and the Schedule(s) of Circuit Details and Schedule(s) of Test Results.',
      'The person ordering the Report should have received the original Report and the inspector should have retained a duplicate.',
      'The original Report should be retained in a safe place and be made available to any person inspecting or undertaking work on the electrical installation in the future. If the property is vacated, this Report will provide the new owner/occupier with details of the condition of the electrical installation at the time the Report was issued.',
      'Section D (Extent and Limitations) should identify fully the extent of the installation covered by this Report and any limitations on the inspection and testing. The inspector should have agreed these aspects with the person ordering the Report and with other interested parties (licensing authority, insurance company, mortgage provider and the like) before the inspection was carried out.',
      'Some operational limitations such as inability to gain access to parts of the installation or an item of equipment may have been encountered during the inspection. The inspector should have noted these in Section D.',
      'For items classified in Section K as C1 (Danger present), the safety of those using the installation is at risk, and it is recommended that a skilled person or persons competent in electrical installation work undertakes the necessary remedial work immediately.',
      'For items classified in Section K as C2 (Potentially dangerous), the safety of those using the installation may be at risk and it is recommended that a skilled person or persons competent in electrical installation work undertakes the necessary remedial work as a matter of urgency.',
      'For items classified in Section K as C3 (Improvement recommended), in some cases remedial work may improve the safety of the installation. However, a C3 recommendation is advisory only and does not affect the overall assessment of the Report.',
      'Where further investigation is advised in Section K, this is because the inspection and testing has identified a potential issue for which the inspector is unable to determine a classification code until further investigation has taken place. Further investigation is recommended to obtain the necessary information to reach an appropriate classification.',
      'For safety reasons, the electrical installation should be re-inspected at appropriate intervals by a skilled person competent in such work. The recommended next inspection date is stated in Section F.',
      'Where the installation includes a residual current device (RCD) it should be tested six-monthly by pressing the button marked T or Test. The device should switch off the supply and should then be switched on to restore supply. If it does not operate when the button is pressed, seek expert advice.',
      'Where the installation includes an arc fault detection device (AFDD) with a manual test facility, it should be tested six-monthly by pressing the test button. Where an AFDD has both a test button and automatic test function, follow the manufacturer instructions for test button operation.',
      'Where the installation includes a surge protective device (SPD), the status indicator should be checked to confirm it is operational in accordance with manufacturer information. If not operational, seek expert advice.',
      'Where the installation includes alternative or additional sources of supply, warning notices should be found at the origin or meter position or, if remote from the origin, at the consumer unit or distribution board and at all points of isolation of all sources of supply.'
    ];
    doc.addPage('a4','landscape');frame();
    write(doc,'This Report is an important and valuable document which should be retained for future reference.',10,29,277,{size:8.5,bold:true,maxLines:2});
    doc.autoTable({
      startY:36,
      head:[[{content:'GUIDANCE FOR RECIPIENTS (to be appended to the Report)',colSpan:2,styles:{fontStyle:'bold',fillColor:PALE}}]],
      body:guidance.map((item,i)=>[String(i+1)+'.',pdfText(item)]),
      margin:{left:10,right:10,top:29,bottom:15},tableWidth:277,
      theme:'plain',rowPageBreak:'avoid',
      styles:{fontSize:7.7,cellPadding:1.5,minCellHeight:7.5,textColor:INK,overflow:'linebreak'},
      columnStyles:{0:{cellWidth:12,fontStyle:'bold'},1:{cellWidth:265}},
      didDrawPage:frame
    });
  }

  function renderEicr(doc,cert,schema,opts){
    const worksheet=!!opts.worksheet,f=cert.fields||{},x=10,w=190;
    doc.setPage(1);let y=pageFrame(doc,'ELECTRICAL INSTALLATION CONDITION REPORT',display(cert.number,worksheet,true),schema.standard);
    let top=box(doc,x,y,w,21,'SECTION A: DETAILS OF THE PERSON ORDERING THE REPORT');
    labelValue(doc,'Name',display(f.clientName,worksheet),x+2,top+6,w-4,{labelW:15});
    labelValue(doc,'Address',display(f.clientAddress,worksheet),x+2,top+12,w-4,{labelW:18,maxLines:1});y+=22;

    top=box(doc,x,y,w,22,'SECTION B: REASON FOR PRODUCING THIS REPORT');
    labelValue(doc,'Reason',display(f.reason,worksheet),x+2,top+6,w-4,{labelW:18,maxLines:2});
    labelValue(doc,'Date(s) inspection and testing carried out',display(f.inspectionDates,worksheet),x+2,top+13,w-4,{labelW:52});y+=23;

    top=box(doc,x,y,w,39,'SECTION C: DETAILS OF THE INSTALLATION WHICH IS THE SUBJECT OF THIS REPORT');
    labelValue(doc,'Occupier',display(f.occupier,worksheet),x+2,top+6,62,{labelW:18});
    labelValue(doc,'Installation address',display(f.installationAddress,worksheet),x+66,top+6,122,{labelW:34,maxLines:2});
    labelValue(doc,'Description of premises',display(f.premisesType,worksheet)+' '+display(f.premisesOther,worksheet),x+2,top+15,w-4,{labelW:34});
    labelValue(doc,'Estimated age of wiring system (years)',display(f.age,worksheet),x+2,top+23,65,{labelW:46});
    labelValue(doc,'Evidence of additions/alterations',display(f.additionsEvidence,worksheet),x+69,top+23,63,{labelW:39});
    labelValue(doc,'Estimated age if yes',display(f.additionsAge,worksheet),x+134,top+23,54,{labelW:31});
    labelValue(doc,'Installation records available',display(f.recordsAvailable,worksheet),x+2,top+31,72,{labelW:38});
    labelValue(doc,'Date of last inspection',worksheet?'':fmtDate(f.lastInspection),x+76,top+31,56,{labelW:29});y+=40;

    top=box(doc,x,y,w,54,'SECTION D: EXTENT AND LIMITATIONS OF INSPECTION AND TESTING');
    labelValue(doc,'Parts of installation inspected and tested',display(f.extentInspected,worksheet),x+2,top+7,w-4,{labelW:52,maxLines:2});
    labelValue(doc,'Agreed limitations including reasons',display(f.agreedLimitations,worksheet),x+2,top+18,w-4,{labelW:46,maxLines:2});
    labelValue(doc,'Agreed with',display(f.agreedWith,worksheet),x+2,top+29,90,{labelW:22});
    labelValue(doc,'Operational limitations including reasons',display(f.operationalLimitations,worksheet),x+2,top+38,w-4,{labelW:50,maxLines:2});
    labelValue(doc,'Inspection carried out to BS 7671 amended to',display(f.standardAmendedTo,worksheet),x+2,top+44,w-4,{labelW:57});y+=55;

    top=box(doc,x,y,w,30,'SECTION E: SUMMARY OF THE CONDITION OF THE INSTALLATION');
    labelValue(doc,'Overall assessment',display(f.overallAssessment,worksheet),x+2,top+7,80,{labelW:31});
    labelValue(doc,'General condition of the installation in terms of electrical safety',display(f.generalCondition,worksheet),x+2,top+16,w-4,{labelW:68,maxLines:4});y+=31;

    top=box(doc,x,y,w,23,'SECTION F: RECOMMENDATION FOR NEXT INSPECTION');
    labelValue(doc,'Further inspection recommended before',worksheet?'':fmtDate(f.nextInspectionDate),x+2,top+7,w-4,{labelW:48});
    labelValue(doc,'Reason for recommended interval',display(f.nextInspectionReason,worksheet),x+2,top+13,w-4,{labelW:43,maxLines:2});y+=24;

    top=box(doc,x,y,w,57,'SECTION G: DECLARATION');
    write(doc,'I/We declare that the information in this report, including observations and attached schedules, provides an accurate assessment of the condition of the electrical installation, taking into account the stated extent and limitations.',x+2,top+7,w-4,{size:6.2,lineHeight:3,maxLines:4});
    // All six issued EICR declaration fields for both persons, without
    // inventing extra certificate metadata or omitting their authorisation.
    const signers=[
      {name:f.inspectedBy,signature:f.inspectorSignature,company:f.inspectorCompany,position:f.inspectorPosition,address:f.inspectorAddress,date:f.inspectorDate},
      {name:f.authorisedBy,signature:f.authoriserSignature,company:f.authoriserCompany,position:f.authoriserPosition,address:f.authoriserAddress,date:f.authoriserDate}
    ];
    for(let idx=0;idx<2;idx++){
      const x0=x+2+idx*97,p=signers[idx];
      write(doc,idx===0?'Inspected and tested by:':'Report authorised for issue by:',x0,top+21,91,{size:6,bold:true});
      [
        ['Name (Capitals)',p.name],
        ['Signature',p.signature],
        ['For/on behalf of',p.company],
        ['Position',p.position],
        ['Address',p.address],
        ['Date',worksheet?'':fmtDate(p.date)]
      ].forEach(([label,value],i)=>labelValue(doc,label,display(value,worksheet),x0,top+24+i*4,91,{labelW:30,maxLines:1,valueSize:5.7}));
    }

    doc.addPage('a4','portrait');doc.setPage(2);y=pageFrame(doc,'ELECTRICAL INSTALLATION CONDITION REPORT',display(cert.number,worksheet,true),schema.standard);
    top=box(doc,x,y,w,18,'SECTION H: SCHEDULES AND CONTINUATION SHEET(S) ATTACHED');
    labelValue(doc,'Continuation sheet(s)',display(f.continuationSheets,worksheet),x+2,top+6,60,{labelW:34});
    labelValue(doc,'Schedule(s) of Inspection',display(f.inspectionSchedules,worksheet),x+64,top+6,60,{labelW:39});
    labelValue(doc,'Circuit Details / Test Results',display(f.circuitSchedules,worksheet),x+126,top+6,62,{labelW:39});y+=19;

    top=box(doc,x,y,w,60,'SECTION I: SUPPLY CHARACTERISTICS AND EARTHING ARRANGEMENTS');
    choiceLine(doc,'Earthing arrangement',['TN-C','TN-S','TN-C-S PME','TN-C-S PNB','TT','IT'],String(f.earthingArrangement||'').replace(' (PME)',' PME').replace(' (PNB)',' PNB'),worksheet,x+2,top+6,186,{labelW:25,optionSize:5.4});
    choiceLine(doc,'Supply',['AC','DC'],f.supplyACDC,worksheet,x+2,top+13,50,{labelW:14,optionSize:5.4});
    labelValue(doc,'Number/type of live conductors',display(f.liveConductors,worksheet),x+60,top+13,128,{labelW:45,maxLines:1});
    labelValue(doc,'Nominal voltage U/U0 (V)',display(f.nominalVoltage,worksheet),x+2,top+22,52,{labelW:31});
    labelValue(doc,'Nominal frequency (Hz)',display(f.frequency,worksheet),x+56,top+22,45,{labelW:28});
    labelValue(doc,'Prospective fault current Ipf (kA)',display(f.ipf,worksheet),x+103,top+22,45,{labelW:31});
    labelValue(doc,'External earth fault loop impedance Ze (Ω)',display(f.ze,worksheet),x+150,top+22,38,{labelW:30});
    write(doc,'Supply protective device',x+2,top+32,45,{size:6.4,bold:true});
    labelValue(doc,'BS (EN)',display(f.supplyDeviceBs,worksheet),x+2,top+38,46,{labelW:14});
    labelValue(doc,'Type',display(f.supplyDeviceType,worksheet),x+50,top+38,35,{labelW:10});
    labelValue(doc,'Rated current (A)',display(f.supplyDeviceRating,worksheet),x+87,top+38,45,{labelW:23});
    labelValue(doc,'Breaking capacity (kA)',display(f.supplyBreakingCapacity,worksheet),x+134,top+38,54,{labelW:28});
    choiceLine(doc,'Supply polarity confirmed',['Yes','No'],f.supplyPolarity,worksheet,x+2,top+47,90,{labelW:36});
    choiceLine(doc,'Other sources of supply',['Yes','No'],f.otherSources,worksheet,x+96,top+47,92,{labelW:35});y+=61;

    top=box(doc,x,y,w,91,'SECTION J: PARTICULARS OF INSTALLATION REFERRED TO IN THE CERTIFICATE');
    choiceLine(doc,'Means of earthing',['Distributor','Earth electrode','Both','Other'],String(f.meansOfEarthing||'').replace('Distributor’s facility','Distributor').replace('Installation earth electrode','Earth electrode'),worksheet,x+2,top+6,186,{labelW:25,optionSize:5});
    labelValue(doc,'Maximum demand',display(f.maximumDemand,worksheet)+' '+display(f.maximumDemandUnit,worksheet),x+2,top+13,92,{labelW:27});
    labelValue(doc,'Earth electrode type',display(f.earthElectrodeType,worksheet),x+96,top+13,92,{labelW:27});
    labelValue(doc,'Earth electrode location',display(f.earthElectrodeLocation,worksheet),x+2,top+20,92,{labelW:31});
    labelValue(doc,'RA/Ze (Ω)',display(f.earthElectrodeResistance,worksheet),x+96,top+20,92,{labelW:17});
    write(doc,'Main Protective Conductors',x+2,top+29,55,{size:6.5,bold:true});
    labelValue(doc,'Earthing conductor material',display(f.earthingConductorMaterial,worksheet),x+2,top+36,56,{labelW:34});
    labelValue(doc,'csa mm²',display(f.earthingConductorCsa,worksheet),x+60,top+36,35,{labelW:15});
    labelValue(doc,'Continuity verified',display(f.earthingContinuity,worksheet),x+97,top+36,40,{labelW:24});
    labelValue(doc,'Bonding conductor material',display(f.bondingMaterial,worksheet),x+2,top+43,56,{labelW:34});
    labelValue(doc,'csa mm²',display(f.bondingCsa,worksheet),x+60,top+43,35,{labelW:15});
    labelValue(doc,'Continuity verified',display(f.bondingContinuity,worksheet),x+97,top+43,40,{labelW:24});
    labelValue(doc,'Main protective bonding to',display(f.bondingTo,worksheet),x+139,top+36,49,{labelW:31,maxLines:2});
    write(doc,'Main switch (Isolation device / Switch-fuse / Circuit-breaker / RCD etc.)',x+2,top+54,w-4,{size:6.5,bold:true});
    labelValue(doc,'Location',display(f.mainSwitchLocation,worksheet),x+2,top+61,45,{labelW:14});
    labelValue(doc,'BS (EN)',display(f.mainSwitchBs,worksheet),x+49,top+61,35,{labelW:14});
    labelValue(doc,'No. poles',display(f.mainSwitchPoles,worksheet),x+86,top+61,31,{labelW:16});
    labelValue(doc,'Current A',display(f.mainSwitchCurrent,worksheet),x+119,top+61,31,{labelW:15});
    labelValue(doc,'Voltage V',display(f.mainSwitchVoltage,worksheet),x+152,top+61,36,{labelW:15});
    labelValue(doc,'OCPD type/setting',display(f.mainSwitchDeviceType,worksheet),x+2,top+70,55,{labelW:27});
    labelValue(doc,'Breaking kA',display(f.mainSwitchBreaking,worksheet),x+59,top+70,38,{labelW:19});
    labelValue(doc,'RCD type',display(f.mainRcdType,worksheet),x+99,top+70,32,{labelW:17});
    labelValue(doc,'IΔn mA',display(f.mainRcdIdn,worksheet),x+133,top+70,27,{labelW:14});
    labelValue(doc,'Delay ms',display(f.mainRcdDelay,worksheet),x+162,top+70,26,{labelW:15});
    labelValue(doc,'OCPD rating/setting (A)',display(f.mainSwitchDeviceSetting,worksheet),x+2,top+77,54,{labelW:34});
    labelValue(doc,'RCD measured time (ms)',display(f.mainRcdTime,worksheet),x+58,top+77,59,{labelW:38});
    labelValue(doc,'RCD breaking capacity (kA)',display(f.mainRcdBreaking,worksheet),x+119,top+77,69,{labelW:45});
    y+=92;

    top=box(doc,x,y,w,80,'SECTION K: OBSERVATIONS');
    const obs=safeRows(cert.tables?.observations);
    doc.autoTable({
      startY:top+1,
      head:[['Item No.','Observation(s)','Classification code','Schedule ref.']],
      body:Array.from({length:6},(_,idx)=>{
        const r=obs[idx]||{};
        return [worksheet?'':pdfText(r.item||''),worksheet?'':pdfText(r.observation||''),worksheet?'':pdfText(r.code||''),worksheet?'':pdfText(r.scheduleRef||'')];
      }),
      margin:{left:x,right:210-(x+w)},tableWidth:w,theme:'grid',
      styles:{fontSize:5.8,cellPadding:1,minCellHeight:8,lineColor:LINE,lineWidth:.12,textColor:INK},
      headStyles:{fillColor:[255,255,255],textColor:INK,fontStyle:'bold',lineColor:LINE,lineWidth:.12},
      columnStyles:{0:{cellWidth:17},1:{cellWidth:112},2:{cellWidth:31},3:{cellWidth:30}}
    });
    renderEicrInspection(doc,cert,schema,opts);
    renderCircuitSchedules(doc,cert,schema,opts);
  }

  function renderEicrInspection(doc,cert,schema,opts){
    const worksheet=!!opts.worksheet,rows=safeRows(cert.tables?.eicrInspection);
    doc.addPage('a4','portrait');
    let first=true;
    doc.autoTable({
      startY:31,
      head:[
        [{content:'CONDITION REPORT SCHEDULE OF INSPECTION',colSpan:3,styles:{fontStyle:'bold',fontSize:8}}],
        ['Item No.','Description','Outcome']
      ],
      body:rows.map(r=>[pdfText(r.item||''),pdfText(r.description||''),worksheet?'':pdfText(r.outcome||'')]),
      margin:{left:10,right:10,top:31,bottom:12},
      theme:'grid',
      rowPageBreak:'avoid',
      styles:{fontSize:5.4,cellPadding:.85,minCellHeight:5.6,lineColor:LINE,lineWidth:.12,textColor:INK,valign:'middle'},
      headStyles:{fillColor:[255,255,255],textColor:INK,lineColor:LINE,lineWidth:.12},
      columnStyles:{0:{cellWidth:18},1:{cellWidth:147},2:{cellWidth:25,halign:'center'}},
      didDrawPage:()=>{
        pageFrame(doc,'CONDITION REPORT SCHEDULE OF INSPECTION',display(cert.number,worksheet,true),schema.standard);
        if(first){
          write(doc,'Outcomes: S = Satisfactory; C1/C2 = Unacceptable; C3 = Improvement recommended; FI = Further investigation; N/V = Not verified; LIM = Limitation; N/A = Not applicable',10,27,190,{size:5.4});
          first=false;
        }
      }
    });
  }

  function renderCircuitSchedules(doc,cert,schema,opts){
    const worksheet=!!opts.worksheet;
    const boards=boardRows(cert);
    boards.forEach((board,bi)=>{
      const ref=board.ref||('DB'+(bi+1));
      const circuits=circuitsForBoard(cert,ref,bi===0);
      const chunks=[];
      if(circuits.length){
        for(let i=0;i<circuits.length;i+=8)chunks.push(circuits.slice(i,i+8));
      }else chunks.push([]);
      chunks.forEach((chunk,chunkIndex)=>{
        doc.addPage('a4','landscape');
        pageFrame(doc,'SCHEDULE OF CIRCUIT DETAILS',display(cert.number,worksheet,true),schema.standard);
        const W=doc.internal.pageSize.getWidth(),x=10,w=W-20;
        const y=27;
        write(doc,'Distribution board/Consumer unit details',x,y,w,{size:7,bold:true});
        // Flexible board cells preserve long SPD/device/location text without overlap.
        // The printable header records BS 7671 Appendix 6 circuit-schedule
        // information only. CU make, model and module counts are internal photo
        // recognition aids, not extra certificate fields.
        const distributionBs=board.distributionOcpdBs||'';
        const distributionType=board.distributionOcpdType||'';
        const distributionRating=board.distributionOcpdRating||'';
        const spdSource=String(board.spd||'').trim();
        const spdMatch=spdSource.match(/\bType\s*([123])(?:\s*\+\s*(?:Type\s*)?([123]))?/i);
        const spdCertified=/^No SPD\s*\/\s*N\/A$|^N\/A$/i.test(spdSource)?'N/A':spdMatch?'T'+spdMatch[1]+(spdMatch[2]?' + T'+spdMatch[2]:''):/^T[123](?:\s*\+\s*T[123])?$/i.test(spdSource)?spdSource:'';
        const boardCells=[
          [[['DB/CU reference: ',ref]],[['Location: ',board.location]],[['Supplied from: ',board.suppliedFrom]]],
          [[['Distribution circuit OCPD - BS (EN): ',distributionBs]],[['Type: ',distributionType]],[['Rating / setting (A): ',distributionRating]]],
          [[['SPD type(s): ',spdCertified]],[['RCD - BS (EN): ',board.rcdBs],['  Type: ',board.rcdType]],[['RCD rating (A): ',board.rcdRating],['  IΔn (mA): ',board.rcdIdn]]]
        ];
        // One shared board-details grid for both schedule pages: identical
        // 3 columns x 3 rows, cell dimensions, borders and content origin.
        // Using one renderer prevents the test schedule creeping upwards when
        // its board characteristics are short or blank.
        const drawScheduleBoardGrid=(cells,keys,kind)=>{
          doc.autoTable({
            startY:y+3,head:[],scheduleKind:kind,
            editResolve:(row,col)=>{
              const entry=keys[row]?.[col];
              if(!cert.tables?.boards?.[bi]||!entry)return [];
              return [entry].flat().map(key=>({scope:'board',kind:'boards',index:bi,key}));
            },
            body:cells.map(row=>row.map(parts=>parts.map(pair=>pair.join('')).join(''))),
            margin:{left:x,right:10},tableWidth:w,theme:'grid',
            styles:{fontSize:7.2,cellPadding:2,minCellHeight:11.5,lineColor:LINE,lineWidth:.12,textColor:INK,overflow:'linebreak'},
            columnStyles:{0:{cellWidth:w/3},1:{cellWidth:w/3},2:{cellWidth:w/3}},
            didParseCell:data=>{
              if(data.section==='body')data.cell.text=[''];
            },
            didDrawCell:data=>{
              if(data.section!=='body')return;
              const parts=cells[data.row.index]?.[data.column.index]||[];
              const runs=parts.flatMap(([label,value])=>[
                {text:label,bold:true},{text:worksheet?'':String(value??''),bold:false}
              ]);
              writeRuns(doc,runs,data.cell.x+2,data.cell.y+4.9,data.cell.width-4,7.2,3.6,3);
            }
          });
          return doc.lastAutoTable.finalY+3;
        };
        const circuitBoardKeys=[
          ['ref','location','suppliedFrom'],
          ['distributionOcpdBs','distributionOcpdType','distributionOcpdRating'],
          ['spd',['rcdBs','rcdType'],['rcdRating','rcdIdn']]
        ];
        const circuitStartY=drawScheduleBoardGrid(boardCells,circuitBoardKeys,'circuit');
        const cols=[
          ['1','Circuit number','circuitNo'],['2','Circuit description','description'],['3','Type of wiring','wiringType'],['4','Reference method','refMethod'],
          ['5','Number of points served','points'],['6','Live (mm²)','liveCsa'],['7','CPC (mm²)','cpcCsa'],['8','BS (EN)','ocpdBs'],
          ['9','Type','ocpdType'],['10','Rating (A)','ocpdRating'],['11','Breaking capacity (kA)','breakingCapacity'],['12','Maximum permitted Zs (Ω)','maxZs'],
          ['13','BS (EN)','rcdBs'],['14','Type','rcdType'],['15','IΔn (mA)','rcdIdn'],['16','Rating (A)','rcdRating']
        ];
        const rows=[];
        for(let r=0;r<8;r++){
          const item=chunk[r]?.detail||{};
          rows.push(cols.map(c=>{
            let z=item[c[2]];
            if(c[2]==='wiringType'){
              z=wiringCode(z); // Installation notes stay with internal job data, not appended to the IET wiring-type field.
            }
            return worksheet?'':pdfText(z??'');
          }));
        }
        doc.autoTable({
          startY:circuitStartY,
          head:[
            [{content:'CIRCUIT DETAILS',colSpan:16,styles:{fontStyle:'bold',fontSize:7}}],
            [{content:'',colSpan:2},{content:'Conductor details',colSpan:5},{content:'Overcurrent protective device',colSpan:5},{content:'RCD',colSpan:4}],
            cols.map(c=>pdfText(c[1]))
          ],
          // Reserve a fixed, printer-safe bottom strip for wiring codes on EVERY circuit page.
          body:rows,margin:{left:x,right:10,bottom:39},theme:'grid',rowPageBreak:'avoid',
          styles:{fontSize:6.2,cellPadding:.72,minCellHeight:9,lineColor:LINE,lineWidth:.12,textColor:INK,halign:'center',valign:'middle',overflow:'linebreak'},
          headStyles:{fillColor:[255,255,255],textColor:INK,fontStyle:'bold',lineColor:LINE,lineWidth:.12},
          columnStyles:{0:{cellWidth:10},1:{cellWidth:44,halign:'left'},2:{cellWidth:17},3:{cellWidth:15},4:{cellWidth:15},5:{cellWidth:14},6:{cellWidth:14},7:{cellWidth:22},8:{cellWidth:12},9:{cellWidth:12},10:{cellWidth:17},11:{cellWidth:19},12:{cellWidth:23},13:{cellWidth:14},14:{cellWidth:15},15:{cellWidth:14}}
        });
        // Fixed bottom legend regardless of how many circuits were entered.
        // Do not anchor it to finalY (which moves up/down between customers).
        if(doc.lastAutoTable.finalY>177)throw new Error('Circuit rows overlap bottom wiring-type legend');
        const ky=181;
        write(doc,'CODES FOR TYPES OF WIRING',x,ky,w,{size:7.2,bold:true});
        write(doc,'A Thermoplastic insulated/sheathed · B Thermoplastic in metallic conduit · C Thermoplastic in non-metallic conduit · D Thermoplastic in metallic trunking · E Thermoplastic in non-metallic trunking · F Thermoplastic SWA · G Thermosetting SWA · H Mineral insulated · O Other',x,ky+5,w,{size:6.6,maxLines:3,lineHeight:3.8});

        doc.addPage('a4','landscape');
        pageFrame(doc,'SCHEDULE OF TEST RESULTS',display(cert.number,worksheet,true),schema.standard);
        write(doc,'Distribution board/Consumer unit details',x,y,w,{size:7,bold:true});
        const testBoardCells=[
          [[['DB/CU reference: ',ref]],[['Location: ',board.location]],[['Supplied from: ',board.suppliedFrom]]],
          [[['Zdb (Ohms): ',board.zdb]],[['Ipf (kA): ',board.ipf]],[['Correct polarity: ',board.polarity]]],
          [[['Phase sequence: ',board.phaseSequence]],[['SPD operational: ',board.spdOperational]],[]]
        ];
        const testBoardKeys=[
          ['ref','location','suppliedFrom'],
          ['zdb','ipf','polarity'],
          ['phaseSequence','spdOperational',null]
        ];
        const testStartY=drawScheduleBoardGrid(testBoardCells,testBoardKeys,'test');
        if(Math.abs(testStartY-circuitStartY)>0.2)
          throw new Error('Circuit and test board grid heights differ; circuit rows must align');
        const tcols=[
          ['17','Circuit number','circuitNo'],['18','r1 (line) Ω','r1'],['19','rn (neutral) Ω','rn'],['20','r2 (CPC) Ω','r2'],['21','(R1 + R2) Ω','r1r2'],['22','R2 (Ω)','r2only'],
          ['23','Test voltage (V)','irVoltage'],['24','Live - Live (MΩ)','irLL'],['25','Live - Earth (MΩ)','irLE'],['26','Polarity','polarity'],['27','Maximum measured Zs (Ω)','zs'],
          ['28','Disconnection time (ms)','rcdTime'],['29','Test button operation','rcdButton'],['30','Manual test button operation','afddButton'],['31','Remarks','remarks']
        ];
        const trows=[];
        for(let r=0;r<8;r++){
          const item=chunk[r]||{},d=item.detail||{},t=item.test||{};
          const merged={...d,...t};
          trows.push(tcols.map(col=>{
            if(worksheet)return '';
            const result=String(merged[col[2]]??'').trim();
            if(cert.type==='eicr'&&['polarity','rcdButton','afddButton'].includes(col[2])&&/^(?:✓|✔|✕|✗|pass|fail|yes|no)$/i.test(result))return '';
            return pdfText(result);
          }));
        }
        doc.autoTable({
          startY:testStartY,
          head:[
            [{content:'TEST RESULTS',colSpan:15,styles:{fontStyle:'bold',fontSize:7}}],
            [{content:'',colSpan:1},{content:'Continuity (Ohms)',colSpan:5},{content:'Insulation resistance',colSpan:3},{content:'',colSpan:2},{content:'RCD',colSpan:2},{content:'AFDD',colSpan:1},{content:'',colSpan:1}],
            tcols.map(c=>pdfText(c[1]))
          ],
          // Reserve a fixed bottom strip for instrument IDs and tester sign-off.
          body:trows,margin:{left:x,right:10,bottom:39},theme:'grid',rowPageBreak:'avoid',
          styles:{fontSize:6.2,cellPadding:.72,minCellHeight:9,lineColor:LINE,lineWidth:.12,textColor:INK,halign:'center',valign:'middle',overflow:'linebreak'},
          headStyles:{fillColor:[255,255,255],textColor:INK,fontStyle:'bold',lineColor:LINE,lineWidth:.12},
          columnStyles:{0:{cellWidth:10},1:{cellWidth:14},2:{cellWidth:14},3:{cellWidth:14},4:{cellWidth:16},5:{cellWidth:13},6:{cellWidth:15},7:{cellWidth:17},8:{cellWidth:17},9:{cellWidth:15},10:{cellWidth:17},11:{cellWidth:19},12:{cellWidth:19},13:{cellWidth:19},14:{cellWidth:58,halign:'left'}},
          didDrawCell:data=>{
            if(worksheet||cert.type!=='eicr'||data.section!=='body'||![9,12,13].includes(data.column.index))return;
            const record=chunk[data.row.index];
            if(!record)return;
            const key=tcols[data.column.index][2];
            const raw=String(record.test?.[key]??record.detail?.[key]??'').trim();
            const tick=/^(?:✓|✔|pass|yes)$/i.test(raw);
            const cross=/^(?:✕|✗|fail|no)$/i.test(raw);
            if(!tick&&!cross)return;
            const cell=data.cell,cx=cell.x+cell.width/2,cy=cell.y+cell.height/2;
            doc.setLineWidth(.45);
            doc.setDrawColor(...(tick?BLUE:[170,35,35]));
            if(tick){
              doc.line(cx-2,cy,cx-.6,cy+1.5);
              doc.line(cx-.6,cy+1.5,cx+2.6,cy-2);
            }else{
              doc.line(cx-2,cy-2,cx+2,cy+2);
              doc.line(cx-2,cy+2,cx+2,cy-2);
            }
            doc.setLineWidth(.12);
          }
        });
        if(doc.lastAutoTable.finalY>174)throw new Error('Test results overlap bottom instruments/sign-off strip');
        const ty=177;
        const ff=cert.fields||{};
        const testedBy=ff.testedBy||ff.inspector||ff.singleSignatoryName||'';
        const testedDate=ff.testedDate||ff.inspectionDate||ff.singleSignatoryDate||'';
        const testedSignature=ff.testedSignature||ff.inspectorSignature||ff.singleSignatorySignature||'';
        const signatureLine=worksheet?'':String(testedSignature||'').trim();
        write(doc,'Details of test instruments used (serial and/or asset numbers)',x,ty,w,{size:7.2,bold:true});
        const instrumentDetails=[
          ['Multifunction: ',ff.testerSerial],
          ['Continuity: ',ff.instrumentContinuity],
          ['Insulation resistance: ',ff.instrumentInsulation],
          ['Earth fault loop impedance: ',ff.instrumentLoop],
          ['RCD: ',ff.instrumentRcd],
          ['Earth electrode resistance: ',ff.instrumentEarth]
        ];
        instrumentDetails.forEach(([label,value],idx)=>{
          const col=idx%3,row=Math.floor(idx/3);
          const xx=x+col*(w/3);
          writeRuns(doc,[
            {text:label,bold:true},
            {text:worksheet?'':String(value??'').trim(),bold:false}
          ],xx,ty+5+row*5.1,w/3-3,6.7,3.5,2);
        });
        writeRuns(doc,[
          {text:'Tested by name (Capitals): ',bold:true},
          {text:worksheet?'':String(testedBy||'').trim().toUpperCase(),bold:false}
        ],x,ty+17,107,7.2,4,2);
        writeRuns(doc,[
          {text:'Signature: ',bold:true},
          {text:signatureLine,bold:false}
        ],x+110,ty+17,95,7.2,4,2);
        writeRuns(doc,[
          {text:'Date: ',bold:true},
          {text:worksheet?'':fmtDate(testedDate),bold:false}
        ],x+207,ty+17,w-207,7.2,4,2);
      });
    });
  }



  // Recipient information for occupiers and landlords, in the role of the
  // BS 5839-6:2019+A1:2020 Annex F model guidance.
  function renderSmokeRecipientGuidance(doc,cert,schema){
    const heading='DOMESTIC SMOKE AND HEAT ALARM CERTIFICATE';
    const frame=()=>pageFrame(doc,heading,display(cert.number,false,true),schema.standard);
    const items=[
      'Keep this certificate, detector locations and manufacturer instructions. Pass them to future occupiers and responsible persons.',
      'The system grade and category identify the recorded extent of fire detection. Do not assume protection extends to an unlisted room or area.',
      'Test each detector and alarm at the intervals and by the method in the manufacturer instructions. Confirm that warning devices operate as intended. Never use an open flame to test.',
      'Do not paint over, cover, move or disable alarms. Keep devices clear of dust and obstructions in accordance with manufacturer instructions.',
      'Follow manufacturer instructions for batteries, low-battery warnings, mains faults, end-of-life replacement and servicing.',
      'Arrange prompt remedial work for faults, failed devices, faulty interconnections or inadequate warning. Arrange competent maintenance where required by the system grade.',
      'Fire detection is an early-warning measure. Maintain fire precautions, escape routes and an escape plan, and arrange a fire risk assessment where required.',
      'Give the certificate, installation/test records, instructions and relevant drawings to the named recipient and retain evidence of handover.'
    ];
    doc.addPage('a4','portrait');frame();
    doc.autoTable({
      startY:32,
      head:[[{content:'GUIDANCE FOR OCCUPIERS AND LANDLORDS',styles:{fontStyle:'bold',fillColor:PALE,textColor:INK}}]],
      body:items.map((item,i)=>[String(i+1)+'. '+item]),
      margin:{left:10,right:10,top:29,bottom:14},tableWidth:190,theme:'grid',rowPageBreak:'avoid',
      styles:{fontSize:8,cellPadding:2.7,minCellHeight:9.5,lineColor:LINE,lineWidth:.12,textColor:INK,overflow:'linebreak'},
      didDrawPage:frame
    });
  }

  function specialistPartVisiblePdf(cert,part){
    if(cert.type!=='emergency')return true;
    const type=String(cert.fields?.certificateType||'');
    if(type==='Periodic inspection & test')return !['System design information','Installation & supply','Handover documentation'].includes(part.title);
    if(type==='Verification of existing installation')return part.title!=='Installation & supply';
    return true;
  }
  function specialistFieldVisiblePdf(cert,field){
    if(cert.type!=='emergency')return true;
    const type=String(cert.fields?.certificateType||'');
    if(type==='Periodic inspection & test' && ['responsibleSignature','responsibleDate'].includes(field.key))return false;
    if(type==='Verification of existing installation' && ['designerName','designerCompany','designerSignature','designerDate'].includes(field.key))return false;
    if(type!=='Periodic inspection & test' && ['periodicTestType','faultActionRecordRef'].includes(field.key))return false;
    return true;
  }
  function specialistDeclaration(cert,part){
    const title=part.title,kind=String(cert.fields?.certificateType||'');
    if(cert.type==='emergency'){
      const standards='BS 5266-1:2025, BS EN 1838:2024 and BS EN 50172:2024';
      if(title==='Certificate & premises' && kind!=='Periodic inspection & test')
        return 'General declaration by the owner/responsible person: I accept the accompanying applicable design, installation and verification declarations, drawings, photometric evidence and logbook, and record any agreed deviations. The emergency lighting installation or part described is declared to conform to '+standards+' except as recorded.';
      if(title==='System design information' && kind!=='Verification of existing installation')
        return 'Design declaration: I certify that I have designed the emergency lighting installation described here with appropriate skill and care in accordance with '+standards+', except for the specified agreed deviations.';
      if(title==='Installation & supply')
        return 'Installation declaration: I certify that the emergency lighting installation described has been installed with appropriate skill and care in accordance with the agreed design and '+standards+', except for the recorded deviations.';
      if(title==='Verification / test' && kind==='Periodic inspection & test')
        return 'Periodic inspection and test declaration: I certify that the stated emergency lighting devices and records were inspected and tested on the stated date, and that the test results, defects, actions and next due date are recorded below.';
      if(title==='Verification / test' && kind==='Verification of existing installation')
        return 'Existing installation verification declaration: I certify that the stated existing emergency lighting installation was examined and verified against the applicable requirements of '+standards+', subject to the stated limitations, defects and agreed deviations.';
      if(title==='Verification / test')
        return 'Verification declaration: I certify that the completed emergency lighting installation was inspected and tested against the agreed design, including functional operation, rated duration and applicable illumination checks, with results and deviations recorded below.';
      return '';
    }
    if(cert.type==='smoke'){
      if(title==='System classification & design')return 'Design declaration: I certify that the recorded Grade C, D or F domestic fire detection and alarm system has been designed for the stated grade, category, extent and areas protected in accordance with BS 5839-6:2019+A1:2020, except for recorded variations.';
      if(title==='Installation checks')return 'Installation declaration: I certify that the work for which I am responsible was installed in accordance with the documented design and BS 5839-6:2019+A1:2020, except for the recorded variations.';
      if(title==='Commissioning & handover')return 'Commissioning declaration: I certify that the recorded system was tested for satisfactory operation, including interconnection, warning devices and standby functions where applicable, and instructions were handed to the named recipient. The recipient acknowledgement records receipt, not independent technical verification.';
    }
    return '';
  }

  function renderGeneric(doc,cert,schema,opts){
    const worksheet=!!opts.worksheet;
    let y=pageFrame(doc,schema.name.toUpperCase(),display(cert.number,worksheet,true),schema.standard);
    const x=10,w=190;
    schema.sections.forEach(part=>{
      if(!specialistPartVisiblePdf(cert,part))return;
      // Balance the declaration and commissioning sections across two A4
      // pages. Otherwise the last 15–20 form fields can be orphaned on a
      // mostly blank second page even though both pages are printable.
      const balanceBreak=(cert.type==='emergency'&&part.title==='Installation & supply')||
                         (cert.type==='smoke'&&part.title==='Installation checks');
      if(balanceBreak&&y>155){
        doc.addPage('a4','portrait');
        y=pageFrame(doc,schema.name.toUpperCase(),display(cert.number,worksheet,true),schema.standard);
      }
      if(part.type==='section'){
        const rows=part.fields.filter(field=>specialistFieldVisiblePdf(cert,field)).map(field=>{
          const current=field.type==='date'?fmtDate(cert.fields?.[field.key]):String(cert.fields?.[field.key]||'');
          const value=worksheet && field.type==='select' && Array.isArray(field.options) && field.options.length<=8
            ? field.options.map(o=>'[ ] '+pdfText(o)).join('   ')
            : (worksheet?'':pdfText(current));
          return [pdfText(field.label),value];
        });
        const declaration=specialistDeclaration(cert,part);
        if(declaration)rows.unshift(['DECLARATION',pdfText(declaration)]);
        const needed=9+rows.length*7;
        if(y+Math.min(needed,55)>281){
          doc.addPage('a4','portrait');y=pageFrame(doc,schema.name.toUpperCase(),display(cert.number,worksheet,true),schema.standard);
        }
        doc.autoTable({
          startY:y,
          head:[[part.title.toUpperCase(),'']],
          body:rows,
          margin:{left:x,right:10,top:26,bottom:12},
          theme:'grid',rowPageBreak:'avoid',
          styles:{fontSize:6.2,cellPadding:1.2,minCellHeight:6,lineColor:LINE,lineWidth:.12,textColor:INK},
          headStyles:{fillColor:PALE,textColor:INK,fontStyle:'bold',lineColor:LINE,lineWidth:.12},
          columnStyles:{0:{cellWidth:75,fontStyle:'bold'},1:{cellWidth:115}},
          didDrawPage:()=>pageFrame(doc,schema.name.toUpperCase(),display(cert.number,worksheet,true),schema.standard)
        });
        y=doc.lastAutoTable.finalY+4;
      } else if(part.type==='table'){
        const rows=safeRows(cert.tables?.[part.key]);
        if(y>225){doc.addPage('a4','portrait');y=pageFrame(doc,schema.name.toUpperCase(),display(cert.number,worksheet,true),schema.standard);}
        // Wide specialist records (e.g. PAT with 14 per-item columns) are
        // printed vertically per asset so every measured value remains legible.
        if(part.columns.length>8){
          if(!rows.length)return;
          rows.forEach((row,i)=>{
            if(y>215){doc.addPage('a4','portrait');y=pageFrame(doc,schema.name.toUpperCase(),display(cert.number,worksheet,true),schema.standard);}
            doc.autoTable({
              startY:y,head:[[part.title.toUpperCase()+' · ITEM '+(i+1),'']],
              body:part.columns.map(c=>[pdfText(c.label),worksheet?'':pdfText(row?.[c.key]??'')]),
              margin:{left:x,right:10,top:26,bottom:12},
              theme:'grid',rowPageBreak:'avoid',
              styles:{fontSize:7,cellPadding:1.3,minCellHeight:6,lineColor:LINE,lineWidth:.12,textColor:INK},
              headStyles:{fillColor:PALE,textColor:INK,fontStyle:'bold',lineColor:LINE,lineWidth:.12},
              columnStyles:{0:{cellWidth:78,fontStyle:'bold'},1:{cellWidth:112}},
              didDrawPage:()=>pageFrame(doc,schema.name.toUpperCase(),display(cert.number,worksheet,true),schema.standard)
            });
            y=doc.lastAutoTable.finalY+4;
          });
          return;
        }
        doc.autoTable({
          startY:y,
          head:[[...part.columns.map(c=>c.label)]],
          body:rows.map(r=>part.columns.map(c=>worksheet?'':pdfText(r?.[c.key]||''))),
          margin:{left:x,right:10,top:26,bottom:12},theme:'grid',rowPageBreak:'avoid',
          styles:{fontSize:5.6,cellPadding:1,minCellHeight:6,lineColor:LINE,lineWidth:.12,textColor:INK},
          headStyles:{fillColor:PALE,textColor:INK,fontStyle:'bold',lineColor:LINE,lineWidth:.12},
          didDrawPage:()=>pageFrame(doc,schema.name.toUpperCase(),display(cert.number,worksheet,true),schema.standard)
        });
        y=doc.lastAutoTable.finalY+4;
      }
    });
    if(cert.type==='smoke')renderSmokeRecipientGuidance(doc,cert,schema);
  }

  function build({cert,schema,settings={},worksheet=false,editable=false}){
    BRAND=String(settings.companyName||'Sperin Services').slice(0,58);
    const colour=/^#[0-9a-f]{6}$/i.test(settings.reportAccent||'')?settings.reportAccent:'#1869d3';
    const rgb=[parseInt(colour.slice(1,3),16),parseInt(colour.slice(3,5),16),parseInt(colour.slice(5,7),16)];
    BLUE.splice(0,3,...rgb);
    // Do not misissue the combined BS 5839-6 Annex E record as a Grade A
    // certificate. Grade A requires the distinct Annex D certificate suite.
    if(cert.type==='smoke' && String(cert.fields?.grade||'').trim()==='Grade A'){
      throw new Error('Grade A requires separate BS 5839-6 Annex D design, installation and commissioning certificates; this domestic Grade C/D/F certificate cannot be issued for Grade A.');
    }
    if(cert.type==='emergency' && cert.fields?.certificateType==='Small installation certificate' &&
       safeRows(cert.tables?.luminaires).length>25){
      throw new Error('The BS 5266-1:2025 small-installation completion certificate is limited to 25 self-contained luminaires; select the full completion certificate.');
    }
    const C=window.jspdf?.jsPDF;
    if(!C) throw new Error('PDF engine unavailable');
    const doc=new C({unit:'mm',format:'a4',orientation:['eic','eicr'].includes(cert.type)?'landscape':'portrait'});
    // A4 print at 100% without opposite-side registration or double-sided
    // binding offsets in PDF readers that honour PDF ViewerPreferences.
    if(typeof doc.viewerPreferences==='function')doc.viewerPreferences({PrintScaling:'None',Duplex:'Simplex'});
    if(typeof doc.autoTable!=='function') throw new Error('PDF table engine unavailable');
    if(editable)window.SperinPdfEditMap?.install(doc,cert,schema);
    doc.__sperinWorksheet=!!worksheet;
    doc.__sperinSheetId=worksheet?String(cert.siteSheetId||''):'';
    const logo=typeof settings.reportLogo==='string'?settings.reportLogo:'';
    const m=/^data:image\/(png|jpeg);base64,/.exec(logo);
    if(m&&logo.length<=790000)doc.__sperinLogo={data:logo,format:m[1]==='png'?'PNG':'JPEG'};
    const opts={worksheet,settings};
    if(cert.type==='eic')renderEic(doc,cert,schema,opts);
    else if(cert.type==='eicr')renderEicrLandscape(doc,cert,schema,opts);
    else if(cert.type==='minor'){
      renderMinor(doc,cert,schema,opts);
      doc.setProperties({subject:'Sperin Minor Works A4 grid with bold field captions'});
    }
    else renderGeneric(doc,cert,schema,opts);
    if(['pat','ev','solar','commercialFire'].includes(cert.type)){
      for(let page=1;page<=doc.getNumberOfPages();page++){
        doc.setPage(page);
        const width=doc.internal.pageSize.getWidth();
        const height=doc.internal.pageSize.getHeight();
        doc.setFont('helvetica','bold');doc.setFontSize(8);doc.setTextColor(175,38,43);
        doc.text('DRAFT SPECIALIST RECORD - TECHNICAL REVIEW REQUIRED',width/2,height-12,{align:'center'});
        doc.setTextColor(20,28,38);
      }
    }
    if(cert.type!=='minor' && !worksheet && cert.signatureApprovedAt && settings.reportSignature){
      const file=String(settings.reportSignature||'');
      const signed=/^data:image\/(png|jpeg);base64,/.exec(file);
      if(signed&&file.length<790000){
        // Add a separate and explicitly authorised sign-off: never overlay mandatory form test values.
        doc.addPage('a4','portrait');
        pageFrame(doc,'AUTHORISED SIGNATURE ATTACHMENT',String(cert.number||''),schema.standard);
        const name=String(cert.signatureApprovedBy||'Authorised electrician').slice(0,80);
        doc.setFont('helvetica','bold');doc.setFontSize(10);doc.setTextColor(...INK);
        doc.text('Recorded signature: '+name,16,37);
        doc.addImage(file,signed[1]==='png'?'PNG':'JPEG',16,44,75,23,undefined,'FAST');
        doc.setFont('helvetica','normal');doc.setFontSize(8);
        doc.text('Applied to this certificate with explicit user approval on '+String(cert.signatureApprovedAt).slice(0,19),16,76);
        doc.text('The signatory remains responsible for independent verification of inspections and test results.',16,83);
      }
    }
    drawPageFooterAll(doc);
    return doc;
  }

  window.SperinIetForms={build};
})();

