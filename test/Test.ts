import assert from "assert";
import { 
  TestHelpers,
  VaultV2_Abdicate
} from "generated";
const { MockDb, VaultV2 } = TestHelpers;

describe("VaultV2 contract Abdicate event tests", () => {
  // Create mock db
  const mockDb = MockDb.createMockDb();

  // Creating mock for VaultV2 contract Abdicate event
  const event = VaultV2.Abdicate.createMockEvent({/* It mocks event fields with default values. You can overwrite them if you need */});

  it("VaultV2_Abdicate is created correctly", async () => {
    // Processing the event
    const mockDbUpdated = await VaultV2.Abdicate.processEvent({
      event,
      mockDb,
    });

    // Getting the actual entity from the mock database
    let actualVaultV2Abdicate = mockDbUpdated.entities.VaultV2_Abdicate.get(
      `${event.chainId}_${event.block.number}_${event.logIndex}`
    );

    // Creating the expected entity
    const expectedVaultV2Abdicate: VaultV2_Abdicate = {
      id: `${event.chainId}_${event.block.number}_${event.logIndex}`,
      selector: event.params.selector,
      vault_id: event.srcAddress.toLowerCase(),
      blockNumber: BigInt(event.block.number),
      blockTimestamp: BigInt(event.block.timestamp),
      transactionHash: event.transaction.hash,
      logIndex: event.logIndex,
    };
    // Asserting that the entity in the mock database is the same as the expected entity
    assert.deepEqual(actualVaultV2Abdicate, expectedVaultV2Abdicate, "Actual VaultV2Abdicate should be the same as the expectedVaultV2Abdicate");
  });
});
