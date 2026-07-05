import * as chai from 'chai';
import chaiAsPromised from 'chai-as-promised';
import deepEqualInAnyOrder from 'deep-equal-in-any-order';

chai.use(chaiAsPromised);
chai.use(deepEqualInAnyOrder);
export const expect = chai.expect;
