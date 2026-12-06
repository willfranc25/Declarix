import {beforeEach,describe,it,expect,vi} from 'vitest';
const mocks=vi.hoisted(()=>({jobs:vi.fn(),keys:vi.fn(),upload:vi.fn(),patch:vi.fn(),request:vi.fn(),wake:vi.fn().mockResolvedValue(undefined)}));
vi.mock('../services/jobService',()=>({listJobs:mocks.jobs,listInvoiceKeys:mocks.keys,uploadDocument:mocks.upload,patchReview:mocks.patch,documentRequest:mocks.request,wakeExtractionQueue:mocks.wake}));
vi.mock('../services/supabaseClient',()=>({supabase:{from:()=>({select:()=>({eq:()=>({in:()=>({range:async()=>({data:[],error:null})})})})}),storage:{from:()=>({createSignedUrl:async()=>({data:{signedUrl:'https://example.test/preview'}})})}}}));
import store from '../store/uploadQueueStore';
import {setActiveOrganization} from '../services/organizationService';
const company=(id:string)=>({id,accountant_id:'user',name:id,archived:false});
beforeEach(()=>{vi.clearAllMocks();mocks.keys.mockResolvedValue([]);mocks.request.mockReset().mockResolvedValue({started:1});store.getState().reset();setActiveOrganization(company('a'));mocks.patch.mockResolvedValue(undefined);mocks.upload.mockResolvedValue('new');mocks.jobs.mockResolvedValue([]);});
const ready={id:'job',filename:'photo.png',mime_type:'image/png',status:'ready',file_bytes:20,object_path:'user/a/job',result:{documents:[{providerName:'A',date:null,totalAmount:null}]},review:{}};
describe('durable company queue',()=>{
 it('recognizes duplicates within a fresh batch and across all saved invoice keys',async()=>{
  const document={providerRut:'76123456-0',documentType:'Boleta',documentNumber:'001.234'};
  mocks.jobs.mockResolvedValue([{...ready,result:{documents:[document]}},{...ready,id:'other-photo',result:{documents:[{...document,documentNumber:'1234'}]}}]);
  await store.getState().hydrate();
  expect(store.getState().queue.map(q=>q.isDuplicate)).toEqual([false,true]);
  mocks.keys.mockResolvedValue([document]);await store.getState().hydrate();
  expect(store.getState().queue.map(q=>q.isDuplicate)).toEqual([true,true]);
  expect(store.getState().knownInvoiceKeys).toHaveLength(1);
  store.getState().reset();expect(store.getState().knownInvoiceKeys).toEqual([]);
 });
 it('accepts a RUT exception only from manual review, never from model output',async()=>{
  const confirmation={confirmed:true,rut:'78119065K'};
  const result={documents:[{providerRut:'78119065-K',rutConfirmation:confirmation}]};
  mocks.jobs.mockResolvedValue([{...ready,result}]);await store.getState().hydrate();
  expect(store.getState().queue[0].extractedData?.rutConfirmation).toBeNull();
  mocks.jobs.mockResolvedValue([{...ready,result,review:{0:{rutConfirmation:confirmation}}}]);await store.getState().hydrate();
  expect(store.getState().queue[0].review?.rutConfirmation).toEqual(confirmation);
 });
 it('retains unknown fields and provenance for manual review',async()=>{
  mocks.jobs.mockResolvedValue([ready]);await store.getState().hydrate();
  expect(store.getState().queue[0].extractedData).toMatchObject({date:null,totalAmount:null,source_job_id:'job',source_index:0,imagePath:'user/a/job'});
  expect(store.getState().queue[0]).not.toHaveProperty('tempPreviewUrl');
 });
 it('does not leak a delayed result into a different company',async()=>{
  let release:any;mocks.jobs.mockImplementation(()=>new Promise(resolve=>{release=resolve;}));
  const pending=store.getState().hydrate();setActiveOrganization(company('b'));store.getState().reset();release([ready]);await pending;
  expect(store.getState().queue).toEqual([]);
 });
 it('starts at most three uploads and stops adding files after a company switch',async()=>{
  const releases:Array<(value:string)=>void>=[];
  mocks.upload.mockImplementation(()=>new Promise(resolve=>{releases.push(resolve);}));
  const files=['a','b','c','d'].map(name=>new File([name],`${name}.png`));
  const pending=store.getState().addFiles(files);
  expect(mocks.upload).toHaveBeenCalledTimes(3);
  setActiveOrganization(company('b'));store.getState().reset();
  releases.forEach(release=>release('job'));await pending;
  expect(mocks.upload).toHaveBeenCalledTimes(3);
  expect(mocks.upload.mock.calls.every((call)=>call[1]==='a')).toBe(true);
 });
 it('merges corrections in sequence and persists a dismissal',async()=>{
  mocks.jobs.mockResolvedValue([ready]);await store.getState().hydrate();
  store.getState().updateReview('job:0',{providerName:'B'});store.getState().updateReview('job:0',{notes:'Reviewed'});
  await store.getState().flushReviews();
  expect(mocks.patch.mock.calls).toEqual([['job',0,{providerName:'B'}],['job',0,{notes:'Reviewed'}]]);
  mocks.jobs.mockResolvedValue([{...ready,review:{0:{_dismissed:true}}}]);await store.getState().removeItem('job:0');
  expect(store.getState().queue).toEqual([]);
 });
 it('finishes a pending upload without starting extraction or uploading again',async()=>{
  mocks.jobs.mockResolvedValue([{...ready,status:'uploading'}]);await store.getState().hydrate();await store.getState().retryItem('job');
  expect(mocks.request).toHaveBeenCalledWith('complete',{jobId:'job'});expect(mocks.upload).not.toHaveBeenCalled();
 });
 it('keeps successful uploads visible without starting the worker, and lists failed filenames',async()=>{
  mocks.jobs.mockResolvedValue([{...ready,status:'uploaded'}]);
  mocks.upload.mockResolvedValueOnce('job').mockRejectedValueOnce(new Error('Network failed'));
  await store.getState().addFiles([new File(['a'],'a.png'),new File(['b'],'b.png')]);
  expect(store.getState().queue[0].status).toBe('uploaded');
  expect(store.getState().isProcessing).toBe(false);expect(mocks.request).not.toHaveBeenCalled();
  expect(mocks.wake).not.toHaveBeenCalled();
  expect(store.getState().uploadErrors).toEqual([{name:'b.png',message:'Network failed'}]);
  store.getState().reset();await store.getState().hydrate();
  expect(store.getState().queue[0].status).toBe('uploaded');expect(store.getState().isProcessing).toBe(false);
 });
 it('confirms only uploaded jobs once and blocks double clicks and new uploads during confirmation',async()=>{
  mocks.jobs.mockResolvedValue([{...ready,status:'uploaded'}, {...ready,id:'already-queued',status:'queued'}]);await store.getState().hydrate();
  let release:any;mocks.request.mockImplementation(()=>new Promise(resolve=>{release=resolve;}));
  const pending=store.getState().startUploaded();
  expect(await store.getState().startUploaded()).toBe(false);
  expect(await store.getState().addFiles([new File(['a'],'a.png')])).toBe(0);
  expect(mocks.request).toHaveBeenCalledExactlyOnceWith('start',{companyId:'a',jobIds:['job']});
  mocks.jobs.mockResolvedValue([{...ready,status:'queued'}]);release({started:1});expect(await pending).toBe(true);
  expect(mocks.wake).toHaveBeenCalledTimes(1);
  expect(store.getState().queue[0].status).toBe('waiting');expect(store.getState().isStarting).toBe(false);
 });
 it('never confirms files while their upload is in progress and retains them after a failed confirmation',async()=>{
  mocks.jobs.mockResolvedValue([{...ready,status:'uploaded'}]);await store.getState().hydrate();
  store.setState({uploadProgress:{done:0,total:1}});expect(await store.getState().startUploaded()).toBe(false);
  expect(mocks.request).not.toHaveBeenCalled();store.setState({uploadProgress:null});
  mocks.request.mockRejectedValueOnce(new Error('Offline'));expect(await store.getState().startUploaded()).toBe(false);
  expect(store.getState().queue[0].status).toBe('uploaded');expect(store.getState().error).toBe('Offline');
 });
 it('does not hydrate or change the new company when an old confirmation finishes',async()=>{
  mocks.jobs.mockResolvedValue([{...ready,status:'uploaded'}]);await store.getState().hydrate();
  let release:any;mocks.request.mockImplementation(()=>new Promise(resolve=>{release=resolve;}));
  const pending=store.getState().startUploaded();setActiveOrganization(company('b'));store.getState().reset();release({started:1});
  expect(await pending).toBe(false);expect(store.getState().queue).toEqual([]);expect(mocks.jobs).toHaveBeenCalledTimes(1);
 });
 it('unlocks completed uploads while the background refresh is slow',async()=>{
  let release:any;mocks.jobs.mockImplementation(()=>new Promise(resolve=>{release=resolve;}));
  expect(await store.getState().addFiles([new File(['a'],'a.png')])).toBe(1);
  expect(store.getState().uploadProgress).toBeNull();
  expect(store.getState().queue[0].status).toBe('uploaded');
  release([{...ready,id:'new',status:'uploaded'}]);await Promise.resolve();
 });
 it('shows accepted extraction immediately and ignores a stale poll',async()=>{
  mocks.jobs.mockResolvedValue([{...ready,status:'uploaded'}]);await store.getState().hydrate();
  let stale:any,latest:any;
  mocks.jobs.mockImplementationOnce(()=>new Promise(resolve=>{stale=resolve;}))
   .mockImplementationOnce(()=>new Promise(resolve=>{latest=resolve;}));
  const oldPoll=store.getState().hydrate();
  expect(await store.getState().startUploaded()).toBe(true);
  expect(store.getState().isStarting).toBe(false);expect(store.getState().queue[0].status).toBe('waiting');
  stale([{...ready,status:'uploaded'}]);await oldPoll;
  expect(store.getState().queue[0].status).toBe('waiting');
  latest([{...ready,status:'processing'}]);await Promise.resolve();
 });
 it('keeps confirmation errors visible across polling and clears them on a successful retry',async()=>{
  mocks.jobs.mockResolvedValue([{...ready,status:'uploaded'}]);await store.getState().hydrate();
  mocks.request.mockRejectedValueOnce(new Error('Offline'));
  expect(await store.getState().startUploaded()).toBe(false);
  await store.getState().hydrate();
  expect(store.getState().startError).toBe('Offline');expect(store.getState().isStarting).toBe(false);
  expect(await store.getState().startUploaded()).toBe(true);expect(store.getState().startError).toBeNull();
 });
});
