import TaoGuard

open TaoGuard

private def emissionVector (i d t : Nat) : List Nat := [miner i d t, validator i d t, dust i d t]

private def columnVector (stakes weights : List Nat) (n d : Nat) : List Nat :=
  let total := stakes.sum
  let column := (weights.zip stakes).filter (fun p => p.2 > 0)
  let sorted := column.mergeSort (fun a b => a.1 ≥ b.1)
  let cap := capScan sorted 0 total n d
  let clipped := column.map (fun (w, s) => (clip w cap, s))
  [cap, meanScore column total, meanScore clipped total]

def main : IO Unit := do
  IO.println (normalizeWeights [1, 1, 1])
  IO.println (normalizeWeights [0, 0, 0])
  IO.println (columnVector [18, 17, 35, 30] [800000000, 800000000, 0, 100000000] 1 2)
  IO.println (columnVector [2^160, 2^160, 0] [1000000000, 0, 1000000000] 1 2)
  IO.println (columnVector [2^160-1, 2^160+1, 0] [1000000000, 0, 1000000000] 1 2)
  IO.println (columnVector [0, 0] [1000000000, 0] 1 1)
  IO.println (emissionVector 2 1 100)
  IO.println (emissionVector 0 0 100)
  IO.println (emissionVector (2^600+1) (2^600+2) (2^512+7))
