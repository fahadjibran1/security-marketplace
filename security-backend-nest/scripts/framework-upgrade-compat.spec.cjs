'use strict';
// No database, credentials, production origins, or personal data: loopback fixtures only.
require('reflect-metadata');
require('ts-node/register/transpile-only');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { NestFactory } = require('@nestjs/core');
const { Module, Controller, Get, Post, Query, Body, Param, UseGuards, ValidationPipe } = require('@nestjs/common');
const { IsString } = require('class-validator');
const { SwaggerModule, DocumentBuilder } = require('@nestjs/swagger');
const { SseStream } = require('@nestjs/core/router/sse-stream');
const { configureHttpSecurity } = require('../src/config/http-security');
const { createJwtModuleOptions } = require('../src/auth/jwt-module-options');
const { ConfigService } = require('@nestjs/config');
const { JwtService } = require('@nestjs/jwt');

class FixtureDto {}
IsString()(FixtureDto.prototype, 'label');
class FixtureGuard {
  canActivate(ctx) {
    return ctx.switchToHttp().getRequest().headers['x-fixture-role'] === 'admin';
  }
}
class FixtureController {
  getQuery(query) { return query; }
  getId(id) { return { id }; }
  submit(dto) { return dto; }
  restricted() { return { allowed: true }; }
}
const proto = FixtureController.prototype;
const method = (d, k) => d(proto, k, Object.getOwnPropertyDescriptor(proto,k));
Controller('fixture')(FixtureController);
method(Get('query'), 'getQuery'); Query()(proto, 'getQuery', 0);
method(Get('record/:id'), 'getId'); Param('id')(proto, 'getId', 0);
method(Post('submit'), 'submit'); Body()(proto, 'submit', 0);
Reflect.defineMetadata('design:paramtypes', [FixtureDto], proto, 'submit');
method(Get('restricted'), 'restricted'); method(UseGuards(FixtureGuard), 'restricted');
class FixtureModule {}
Module({controllers:[FixtureController]})(FixtureModule);

function testJwtDurationCompatibility() {
  // A synthetic signing key and offline configuration; never call an actual account.
  const secret = 'synthetic-jwt-compatibility-fixture-key';
  for (const [configured, seconds] of [[undefined,86400],['15m',900],['2h',7200],['3600',3]]) {
    const config = new ConfigService({JWT_SECRET:secret,...(configured===undefined?{}:{JWT_EXPIRES_IN:configured})});
    // Do not let host environment variables override synthetic fixture config.
    config.skipProcessEnv = true;
    const options = createJwtModuleOptions(config);
    assert.equal(options.secret,secret);
    assert.equal(options.signOptions.expiresIn,configured??'1d');
    const jwt = new JwtService(options);
    const payload = jwt.verify(jwt.sign({sub:'synthetic-test',iat:2000000000}),{clockTimestamp:2000000000});
    assert.equal(payload.exp-payload.iat,seconds);
  }
  const config = new ConfigService({JWT_SECRET:secret,JWT_EXPIRES_IN:'not-a-duration'});
  config.skipProcessEnv = true;
  assert.throws(()=>new JwtService(createJwtModuleOptions(config)).sign({sub:'synthetic-test'}),/expiresIn/);
  console.log('PASS JWT configured duration, default expiry and invalid value rejection preserved');
}

async function main(){
  testJwtDurationCompatibility();
  const app = await NestFactory.create(FixtureModule, {logger:false});
  try {
    configureHttpSecurity(app, {NODE_ENV:'production'});
    app.useGlobalPipes(new ValidationPipe({whitelist:true,transform:true,forbidNonWhitelisted:true}));
    app.enableCors({origin:['https://fixture.example'],credentials:true});
    const doc = SwaggerModule.createDocument(app, new DocumentBuilder().setTitle('Fixture').setVersion('1').build());
    assert.ok(doc.paths['/fixture/record/{id}']);
    assert.ok(doc.paths['/fixture/submit']);
    await app.listen(0,'127.0.0.1');
    const {port} = app.getHttpServer().address();
    const call = (p,opts) => fetch('http://127.0.0.1:'+port+'/fixture/'+p,opts);
    let r=await call('query?filter%5Bstatus%5D=active&tag=a&tag=b',{headers:{Origin:'https://fixture.example'}});
    assert.equal(r.status,200);
    assert.deepEqual(await r.json(),{filter:{status:'active'},tag:['a','b']});
    assert.equal(r.headers.get('access-control-allow-origin'),'https://fixture.example');
    assert.equal(r.headers.get('access-control-allow-credentials'),'true');
    assert.equal(r.headers.get('x-powered-by'),null);
    assert.equal(r.headers.get('x-frame-options'),'DENY');
    assert.equal(r.headers.get('referrer-policy'),'no-referrer');
    assert.ok(r.headers.get('content-security-policy').includes("default-src 'none'"));
    assert.equal(r.headers.get('permissions-policy'),'camera=(), microphone=(), geolocation=()');
    r=await call('query',{headers:{Origin:'https://other.example'}});
    assert.equal(r.headers.get('access-control-allow-origin'),null);
    r=await call('record/synthetic-01');assert.deepEqual(await r.json(),{id:'synthetic-01'});
    console.log('PASS Express 5 routing, legacy query contract, S4 security headers and CORS');
    r=await call('submit',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({label:'fixture'})});
    assert.equal(r.status,201);assert.deepEqual(await r.json(),{label:'fixture'});
    r=await call('submit',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({label:'fixture',unexpected:true})});
    assert.equal(r.status,400);
    r=await call('submit',{method:'POST',headers:{'Content-Type':'application/json'},body:'{'});
    assert.equal(r.status,400);
    r=await call('restricted');assert.equal(r.status,403);
    r=await call('restricted',{headers:{'x-fixture-role':'guard'}});assert.equal(r.status,403);
    r=await call('restricted',{headers:{'x-fixture-role':'admin'}});assert.equal(r.status,200);
    console.log('PASS JSON parsing, validation, forbidden extra fields and synthetic Nest role guard');
    console.log('PASS Swagger route generation');
    const stream = new SseStream();
    let data='';stream.on('data',chunk=>{data+=String(chunk)});
    const ended=once(stream,'end');
    stream.end({type:'fixture\nname',id:'synthetic\r01',data:'fixture'});
    await ended;
    assert.equal(data,'event: fixturename\nid: synthetic01\ndata: fixture\n\n');
    console.log('PASS patched SSE serialization preserves field boundaries');
  }finally{await app.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1});
