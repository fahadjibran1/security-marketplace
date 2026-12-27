const assert=require('node:assert/strict');
const path=require('node:path'); const fs=require('node:fs'); const os=require('node:os');const {createRequire}=require('node:module');
const root=process.cwd();
const reqFor=p=>createRequire(path.join(root,'node_modules',p,'package.json'));
(async()=>{
 const fixture=fs.mkdtempSync(path.join(os.tmpdir(),'s4-dependency-test-'));
 try{
   // No database, network, or user content; fixtures only.
   const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==','base64');
   const file={mimetype:'image/png',size:png.length,buffer:png};
   const {FileTypeValidator}=require('@nestjs/common');
   const pngValidator=new FileTypeValidator({fileType:'image/png'});
   assert.equal(await pngValidator.isValid(file),true);
   assert.equal(await pngValidator.isValid({...file,buffer:Buffer.from('not a png')}),false);
   assert.equal(await new FileTypeValidator({fileType:'application/pdf'}).isValid(file),false);
   console.log('PASS actual Nest file validator: valid image accepted, spoofed and wrong-type rejected');
   fs.mkdirSync(path.join(fixture,'nested'));
   fs.writeFileSync(path.join(fixture,'nested','entity.js'),'module.exports = class SyntheticEntity {};');
   fs.writeFileSync(path.join(fixture,'nested','another.txt'),'synthetic');
   fs.writeFileSync(path.join(fixture,'nested','settings.json'),'{"test":true}');
   const typeormGlob=reqFor('typeorm')('glob');
   const cliGlob=reqFor('@nestjs/cli')('glob');
   const pattern=fixture.split(path.sep).join('/')+'/**/*.js';
   for(const g of [typeormGlob,cliGlob])assert.deepEqual(g.sync(pattern,{nodir:true}).map(p=>path.basename(p)),['entity.js']);
   const loader=require(path.join(root,'node_modules/typeorm/util/DirectoryExportedClassesLoader.js'));
   const found=await loader.importClassesFromDirectories({log(){}},[pattern]);
   assert.equal(found.length,1);assert.equal(found[0].name,'SyntheticEntity');
   const jsons=loader.importJsonsFromDirectories([fixture.split(path.sep).join('/')+'/**/*.json']);
   assert.deepEqual(jsons,[{test:true}]);
   console.log('PASS TypeORM migration/entity loader and Nest CLI glob fixture discovery');
   const uuid=reqFor('@nestjs/typeorm')('uuid');
   const ids=Array.from({length:32},()=>uuid.v4());
   assert(ids.every(uuid.validate)); assert.equal(new Set(ids).size,32);
   const integ=require(path.join(root,'node_modules/@nestjs/typeorm/dist/common/typeorm.utils.js'));
   assert.match(integ.generateString(),/^[0-9a-f-]{36}$/i);
   console.log('PASS Nest TypeORM provider token generation');
   // Nest CLI 11 uses @inquirer/external-editor instead of its former tmp dependency.
   // Exercise the replacement without launching an editor or touching non-fixture files.
   const {ExternalEditor}=require('@inquirer/external-editor');
   const editor=new ExternalEditor('synthetic',{dir:fixture,prefix:'safe-',postfix:'.txt',mode:0o600});
   try {
     assert.equal(path.dirname(editor.tempFile),fixture);
     assert.equal(fs.readFileSync(editor.tempFile,'utf8'),'synthetic');
     if(process.platform!=='win32')assert.equal(fs.statSync(editor.tempFile).mode & 0o777,0o600);
   }finally{editor.cleanup();}
   assert(!fs.existsSync(editor.tempFile));
   console.log('PASS replacement external-editor temporary-file creation and cleanup');
   const Ajv=reqFor('@angular-devkit/core')('ajv');
   const av=new Ajv().compile({type:'object',properties:{sample:{type:'string'}},required:['sample']});
   assert(av({sample:'yes'}));assert(!av({sample:123}));
   const parser=require('@typescript-eslint/parser');
   assert.equal(parser.parse('const sample: number = 3;', {sourceType:'module',ecmaVersion:2022}).type,'Program');
   console.log('PASS Angular CLI schema validation and TypeScript parser');
   const webpack=reqFor('@nestjs/cli')('webpack');
   fs.writeFileSync(path.join(fixture,'entry.js'),'module.exports = 42;');
   await new Promise((resolve,reject)=>webpack({mode:'production',target:'node',context:fixture,entry:'./entry.js',output:{path:path.join(fixture,'dist'),filename:'bundle.cjs',library:{type:'commonjs2'}}},(err,stats)=>err?reject(err):stats.hasErrors()?reject(new Error(stats.toString({all:false,errors:true}))):resolve()));
   assert.equal(require(path.join(fixture,'dist','bundle.cjs')),42);
   console.log('PASS webpack synthetic production bundle');
   // Evidence for the remaining Nest SSE advisory: static source inventory only;
   // absence of these identifiers is not proof that dynamic usage is impossible.
   const sourceRoot=path.join(root,'src');
   if(fs.existsSync(sourceRoot)){
     const references=[];
     const visit=(dir)=>{
       for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
         const full=path.join(dir,entry.name);
         if(entry.isDirectory())visit(full);
         else if(entry.isFile()&&/\.[cm]?[jt]sx?$/.test(entry.name)&&/\b(?:Sse|SseStream)\b/.test(fs.readFileSync(full,'utf8')))references.push(path.relative(root,full));
       }
     };
     visit(sourceRoot);
     console.log(JSON.stringify({event:'nest_sse_static_source_inventory',reference_count:references.length,files:references,limitation:'identifiers only; manual review required if present'}));
   }else console.log('Nest SSE source inventory skipped: isolated package-only fixture');

 }finally{fs.rmSync(fixture,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1});
