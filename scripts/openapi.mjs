import {writeFile} from 'node:fs/promises';
const routes=`
GET /auth/csrf
POST /auth/signup
POST /auth/login
POST /auth/logout
GET /auth/me
POST /auth/password-reset/request
POST /auth/password-reset/confirm
GET /policies/current
GET /privacy/me/consents
PUT/DELETE /privacy/me/consents/{purpose}
GET/POST /privacy/me/requests
GET /privacy/me/requests/{requestId}/export
GET/POST /posts
GET/PATCH/DELETE /posts/{postId}
POST /posts/{postId}/views
GET/POST /posts/{postId}/comments
PATCH/DELETE /posts/{postId}/comments/{commentId}
PUT/DELETE /posts/{postId}/reaction
POST /reports
GET/POST /me/blocks
DELETE /me/blocks/{blockId}
GET /journal/month
GET /journal/days/{date}
GET /journal/days/{date}/activities
POST /journal/mood-prompt/claim
PUT/DELETE /journal/days/{date}/mood
GET/PUT/DELETE /journal/days/{date}/drawing
PUT/DELETE /journal/days/{date}/note
PUT/DELETE /journal/days/{date}/summary
PUT/DELETE /journal/days/{date}/analysis-corrections
POST /journal/days/{date}/analysis-retry
POST /posts/{postId}/analysis-retry
POST /posts/{postId}/comments/{commentId}/analysis-retry
GET /support/check-in
POST /posts/{postId}/emotion-analysis
POST /posts/{postId}/comments/{commentId}/emotion-analysis
GET /help/resources
GET /chat/sessions/provider-status
GET/POST /chat/sessions
GET/POST /chat/sessions/{sessionId}/messages
POST /chat/sessions/{sessionId}/summary
DELETE /chat/sessions/{sessionId}
GET /support/recipients
GET/POST /support/requests
GET /support/requests/{requestId}
GET /support/requests/by-client-id/{clientRequestId}
GET /teacher/classes
GET /teacher/classes/{classId}/mood-stats
GET /teacher/classes/{classId}/mood-trends
GET /teacher/reference-stats
GET /teacher/school-calendar
GET /teacher/support-overview
GET /teacher/requests
GET /teacher/requests/{requestId}
PATCH /teacher/requests/{requestId}/status
GET /notifications
PUT /notifications/{notificationId}/read
GET/PATCH /admin/school
GET /admin/classes
PATCH /admin/classes/{classId}
GET /admin/members
PATCH/DELETE /admin/members/{memberId}
GET/POST /admin/invitations
DELETE /admin/invitations/{invitationId}
GET /admin/guardian-verifications
PATCH /admin/guardian-verifications/{verificationId}
GET /admin/privacy-requests
PATCH /admin/privacy-requests/{privacyRequestId}
GET/PATCH /admin/support-settings
GET/POST /admin/reference-stat-imports
GET /admin/reports
PATCH /admin/reports/{reportId}
GET/POST /platform/schools
GET/POST /platform/schools/{schoolId}/classes
POST /platform/schools/{schoolId}/administrator-invitations
GET /platform/schools/{schoolId}/classes/{classId}/scores
`;
const s={type:'string'},b={type:'boolean'},i={type:'integer'},v={type:'integer',minimum:0},num={type:'number'},date={type:'string',format:'date'},ts={type:'string',format:'date-time'},uuid={type:'string',maxLength:64,minLength:8};
const en=(...items)=>({type:'string',enum:items}),arr=items=>({type:'array',items}),nu=schema=>({anyOf:[schema,{type:'null'}]}),ref=name=>({$ref:'#/components/schemas/'+name}),obj=(properties,required=Object.keys(properties))=>({type:'object',properties,required});
const schemas={Error:obj({code:s,message:s,requestId:s,fieldErrors:{type:'object'}},['code','message','requestId']),List:obj({items:arr({type:'object'}),nextCursor:nu(s)}),Mood:en('JOY','CALM','WORRIED','SAD','EXCITED'),AnalysisState:en('DISABLED','PENDING','READY','UNAVAILABLE'),Role:en('STUDENT','TEACHER','SCHOOL_ADMIN','PLATFORM_ADMIN'),RequestUrgency:en('STANDARD','QUICK_CHECK'),SupportStatus:en('SENT','ACKNOWLEDGED','SCHEDULING','COMPLETED'),SafetyNotice:obj({kind:en('IMMEDIATE_GUIDANCE','CHECK_IN'),message:s,guidanceVersion:s,expiresAt:ts}),Version:obj({expectedVersion:v})};
schemas.Drawing=obj({version:i,analysisState:ref('AnalysisState'),excludedFromSuggestion:b});schemas.TextEntry=obj({version:i,text:s});schemas.Day=obj({date,mood:nu(ref('Mood')),drawing:nu(ref('Drawing')),note:nu(ref('TextEntry')),summary:nu(ref('TextEntry')),noteAnalysisState:ref('AnalysisState')});schemas.MoodClaim=obj({showPrompt:b,recordDate:date});schemas.Csrf=obj({headerName:s,token:s});schemas.Me=obj({id:s,name:s,role:ref('Role'),schoolName:s,className:nu(s),syntheticClassroom:b,presentationMode:b});schemas.Message=obj({clientMessageId:uuid,message:s,type:en('REPLY','SAFETY_GUIDANCE','FALLBACK'),text:s,safetyNotice:nu(ref('SafetyNotice')),createdAt:ts});schemas.SupportRequest=obj({id:s,studentName:s,teacherName:s,message:s,urgency:ref('RequestUrgency'),status:ref('SupportStatus'),version:i,createdAt:ts,updatedAt:ts,history:arr(obj({status:ref('SupportStatus'),at:ts}))},['id','message','urgency','status','version','createdAt','updatedAt','history']);schemas.DayStats=obj({date,status:en('VISIBLE','SUPPRESSED','NO_DATA'),participantCount:i,distribution:obj(Object.fromEntries(schemas.Mood.enum.map(m=>[m,i])))},['date','status']);schemas.SupportScore=obj({status:en('NOT_SCORED','COMPLETE','PARTIAL'),total:nu(i),trendPoints:nu(i),publicComponents:arr(obj({sourceId:s,metricId:s,status:en('AVAILABLE','UNAVAILABLE'),points:nu(i),regionValue:nu(num),nationalValue:nu(num),unit:s,populationGroup:s,fromYear:nu(i),toYear:nu(i),sourceUrl:s})),ruleVersion:s});schemas.Trend=obj({visibility:en('VISIBLE','SUPPRESSED','NO_DATA'),currentWeek:{type:'object'},previousWeek:{type:'object'},changePp:num,supportScore:ref('SupportScore'),alertPriority:nu(en('STANDARD','PRIORITY'))},['visibility','supportScore','alertPriority']);
const platform='/platform/schools',platformClasses=platform+'/{schoolId}/classes',platformScores=platformClasses+'/{classId}/scores';
const school=obj({id:s,name:s,regionCode:s}),schoolClass=obj({id:s,name:s,enrollment:i});
const scoreAnalysisState=en('NO_RECORD','DISABLED','PENDING','READY','UNAVAILABLE','EXCLUDED');
const scoreDay=obj({date,mood:nu(ref('Mood')),moodPoints:i,textPoints:num,drawingPoints:i,points:num,notePoints:num,postPoints:num,commentPoints:num,communityPoints:num,chatPoints:num,hasChat:b,noteAnalysisState:scoreAnalysisState,drawingAnalysisState:scoreAnalysisState});
const scorePage=obj({syntheticOnly:{const:true},date,threshold:i,drawingScoring:b,items:arr(obj({id:s,name:s,email:s,total:num,meetsThreshold:b,days:arr(scoreDay)},['id','name','total','meetsThreshold','days'])),nextCursor:nu(s)});
const inputs={
 'POST /journal/days/{date}/analysis-retry':obj({source:en('NOTE','DRAWING'),expectedVersion:v}),
 'POST /posts/{postId}/analysis-retry':ref('Version'),'POST /posts/{postId}/comments/{commentId}/analysis-retry':ref('Version'),
 ['POST '+platform]:obj({name:s,regionCode:s}),['POST '+platformClasses]:obj({name:s,enrollment:i},['name']),
'POST /auth/signup':obj({email:s,password:s,name:s,inviteCode:s}),'POST /auth/login':obj({email:s,password:s}),'POST /auth/password-reset/request':obj({email:s}),'POST /auth/password-reset/confirm':obj({token:s,password:s}),'PUT /privacy/me/consents/{purpose}':obj({noticeVersion:s,granted:{const:true}}),'POST /privacy/me/requests':obj({kind:en('ACCESS','DELETE')}),
'POST /posts':obj({title:s,text:s}),'PATCH /posts/{postId}':obj({title:s,text:s,expectedVersion:v}),'DELETE /posts/{postId}':ref('Version'),'POST /posts/{postId}/comments':obj({text:s}),'PATCH /posts/{postId}/comments/{commentId}':obj({text:s,expectedVersion:v}),'DELETE /posts/{postId}/comments/{commentId}':ref('Version'),'POST /reports':obj({postId:s,reason:s}),'POST /me/blocks':obj({postId:s,commentId:s},['postId']),
'POST /journal/mood-prompt/claim':obj({clientRequestId:uuid}),'PUT /journal/days/{date}/mood':obj({mood:ref('Mood')}),'PUT /journal/days/{date}/drawing':obj({expectedVersion:v,file:{type:'string',format:'binary'}}),'PUT /journal/days/{date}/note':obj({text:s,expectedVersion:v}),'PUT /journal/days/{date}/summary':obj({text:s,expectedVersion:v}),'DELETE /journal/days/{date}/note':ref('Version'),'DELETE /journal/days/{date}/summary':ref('Version'),'DELETE /journal/days/{date}/drawing':ref('Version'),'PUT /journal/days/{date}/analysis-corrections':obj({source:{const:'DRAWING'},sourceVersion:i}),'DELETE /journal/days/{date}/analysis-corrections':obj({source:{const:'DRAWING'},sourceVersion:i}),
'POST /chat/sessions/{sessionId}/messages':obj({clientMessageId:uuid,message:s}),'POST /support/requests':obj({teacherId:s,message:s,consent:{const:true},consentNoticeVersion:s,clientRequestId:uuid,urgency:{...ref('RequestUrgency'),default:'STANDARD'}},['teacherId','message','consent','consentNoticeVersion','clientRequestId']),'PATCH /teacher/requests/{requestId}/status':obj({status:ref('SupportStatus'),expectedVersion:v}),
'PATCH /admin/classes/{classId}':obj({name:s,enrollment:i,teacherIds:arr(s)},[]),'PATCH /admin/members/{memberId}':obj({classId:nu(s),approved:b,enabled:b},[]),'DELETE /admin/members/{memberId}':obj({confirmName:s}),'POST /admin/invitations':obj({role:en('STUDENT','TEACHER'),classId:nu(s),guardianRequired:b},['role']),'PATCH /admin/guardian-verifications/{verificationId}':obj({verified:{const:true}}),'PATCH /admin/privacy-requests/{privacyRequestId}':obj({status:en('COMPLETED','REJECTED')}),'POST /admin/reference-stat-imports':obj({sourceId:en('NARS_SCREENING','DT_1B34E11','DT_920023_A011','DT_920023_B025'),mode:en('KOSIS_SYNC','CSV_UPLOAD'),file:{type:'string',format:'binary'}},['sourceId','mode']),'PATCH /admin/reports/{reportId}':obj({action:en('HIDE','RESTORE'),reason:s})};
for(const path of ['/admin/school','/admin/support-settings'])inputs['PATCH '+path]=obj({name:s,regionCode:s,availableHours:s,alternative:s,alertsEnabled:b,thresholdPp:num,weeStatus:en('PRESENT','ABSENT','UNKNOWN'),staffingStatus:en('MEETS_PLAN','BELOW_PLAN','UNKNOWN'),verifiedOn:nu(date),evidence:nu(s),neisOfficeCode:nu(s),neisSchoolCode:nu(s)},[]);
const emotion=obj({state:en('READY','UNCERTAIN','UNAVAILABLE'),emotion:en('기쁨','슬픔','분노','불안','당황','상처'),score:{type:'number',minimum:0,maximum:1},modelVersion:s},['state']);
const analysis=obj({analysisState:ref('AnalysisState')});
const out={
 'GET /support/check-in':obj({suggested:b}),
 'POST /journal/days/{date}/analysis-retry':analysis,'POST /posts/{postId}/analysis-retry':analysis,'POST /posts/{postId}/comments/{commentId}/analysis-retry':analysis,
 ['GET '+platform]:obj({items:arr(school),nextCursor:nu(s)}),['POST '+platform]:school,
 ['GET '+platformClasses]:obj({items:arr(schoolClass),nextCursor:nu(s)}),['POST '+platformClasses]:schoolClass,
 ['POST '+platform+'/{schoolId}/administrator-invitations']:obj({inviteCode:s,expiresAt:ts}),
 ['GET '+platformScores]:scorePage,'GET /chat/sessions/provider-status':obj({status:en('NOT_CONFIGURED','UNAVAILABLE','CONSENT_REQUIRED','CONFIGURED')}),'POST /posts/{postId}/emotion-analysis':emotion,'POST /posts/{postId}/comments/{commentId}/emotion-analysis':emotion,'GET /teacher/support-overview':obj({unacknowledged:i,quickChecks:i,inProgress:i}),'GET /teacher/school-calendar':obj({month:s,status:en('AVAILABLE','NOT_CONFIGURED','UNAVAILABLE'),items:arr(obj({date,title:s})),nextCursor:nu(s),sourceUrl:s}),'GET /chat/sessions':obj({session:nu(obj({id:s,expiresAt:ts}))}),'POST /chat/sessions/{sessionId}/summary':obj({type:en('SUMMARY','LOCAL_DRAFT','SAFETY_GUIDANCE'),text:s,safetyNotice:ref('SafetyNotice')},['type']),'GET /auth/csrf':ref('Csrf'),'GET /auth/me':ref('Me'),'GET /journal/days/{date}':ref('Day'),'POST /journal/mood-prompt/claim':ref('MoodClaim'),'PUT /journal/days/{date}/drawing':ref('Drawing'),'GET /journal/days/{date}/drawing':{type:'string',format:'binary'},'POST /chat/sessions/{sessionId}/messages':ref('Message'),'POST /support/requests':ref('SupportRequest'),'GET /support/requests/{requestId}':ref('SupportRequest'),'GET /support/requests/by-client-id/{clientRequestId}':ref('SupportRequest'),'GET /teacher/requests/{requestId}':ref('SupportRequest'),'PATCH /teacher/requests/{requestId}/status':ref('SupportRequest'),'GET /teacher/classes/{classId}/mood-stats':obj({today:ref('DayStats'),days:arr(ref('DayStats'))}),'GET /teacher/classes/{classId}/mood-trends':ref('Trend')};
const paths={};const cursor=[platformScores,'/posts','/posts/{postId}/comments','/support/requests','/teacher/requests','/teacher/reference-stats','/notifications','/admin/members','/admin/reference-stat-imports'];
const lists=[...cursor,'/privacy/me/consents','/privacy/me/requests','/me/blocks','/journal/days/{date}/activities','/chat/sessions/{sessionId}/messages','/teacher/classes','/admin/classes','/admin/invitations','/admin/guardian-verifications','/admin/privacy-requests','/admin/reports'];
for(const line of routes.trim().split('\n')){const [verbs,url]=line.split(' ');for(const method of verbs.split('/')){const key=method+' '+url;const multipart=key==='PUT /journal/days/{date}/drawing'||key==='POST /admin/reference-stat-imports';const noAuth=url==='/help/resources'||(url.startsWith('/auth/')&&!['/auth/me','/auth/logout'].includes(url));const parameter=(name,where,schema,required=false)=>({name,in:where,schema,required});
const parameters=[...Array.from(url.matchAll(/\{(\w+)\}/g),x=>parameter(x[1],'path',x[1]==='date'?date:s,true)),...(method==='GET'?[]:[parameter('X-CSRF-TOKEN','header',s,true)])];
if(method==='GET'&&cursor.includes(url))parameters.push(parameter('cursor','query',s));if(url==='/teacher/requests')parameters.push(parameter('view','query',en('ALL','OPEN','SENT')));if(url==='/admin/members')parameters.push(parameter('role','query',en('STUDENT','TEACHER')));if(url.endsWith('/month'))parameters.push(parameter('month','query',{type:'string',pattern:'^\\d{4}-\\d{2}$'},true));if(url.endsWith('/school-calendar'))parameters.push(parameter('month','query',{type:'string',pattern:'^\\d{4}-\\d{2}$'}));if(url.endsWith('/activities'))parameters.push(parameter('type','query',en('VIEWED','POSTED','COMMENTED','REACTED')));
const responseSchema=out[key]??(method==='GET'&&lists.includes(url)?ref('List'):{type:'object'});const successType=key==='GET /journal/days/{date}/drawing'?'image/png':'application/json';
(paths[url]??={})[method.toLowerCase()]={operationId:method.toLowerCase()+url.replace(/[^a-zA-Z0-9]/g,'_'),tags:[url.split('/')[1]],...(url===platformScores?{description:'demo 프로필 합성 학급/고정 합성 계정만 조회합니다.'}:{}),...(url.endsWith('/emotion-analysis')?{description:'demo 합성 입력 전용. 작성자 본인과 분석 동의가 필요하며 결과는 저장하지 않습니다.'}:{}),parameters,...(noAuth?{security:[]}:{}),...(inputs[key]?{requestBody:{required:true,content:{[multipart?'multipart/form-data':'application/json']:{schema:inputs[key]}}}}:{}),responses:{'200':{description:'성공',content:{[successType]:{schema:responseSchema}}},default:{description:'공통 오류',content:{'application/json':{schema:ref('Error')}}}}};}}
await writeFile(new URL('../docs/openapi-public.json',import.meta.url),JSON.stringify({openapi:'3.1.0',info:{title:'틈새 공개 API',version:'0.1.0',description:'학교 웹앱용 API. 브라우저는 동일 출처에서 CSRF 토큰과 쿠키를 사용합니다.'},servers:[{url:'/api/v1'}],security:[{session:[]}],components:{schemas,securitySchemes:{session:{type:'apiKey',in:'cookie',name:'JSESSIONID'}}},paths},null,2)+'\n');
