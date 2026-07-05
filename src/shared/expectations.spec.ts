import * as chai from 'chai';
import chaiAsPromised from 'chai-as-promised';
import chaiSubSet from 'chai-subset';
import deepEqualInAnyOrder from 'deep-equal-in-any-order';
import chaiExclude from 'chai-exclude';
import chaiAlmost from 'chai-almost';

chai
  .use(chaiAlmost())
  .use(chaiAsPromised)
  .use(deepEqualInAnyOrder)
  .use(chaiSubSet)
  .use(chaiExclude);

export const expect = chai.expect;
