# Binary Search Implementation

This document explains a binary search implementation in JavaScript.

## Overview

Binary search is an efficient algorithm for finding an element in a sorted array. It works by repeatedly dividing the search interval in half.

## Implementation

```javascript
function binarySearch(arr, target) {
  let left = 0, right = arr.length - 1;

  while (left <= right) {
    const mid = Math.floor((left + right) / 2);

    if (arr[mid] === target) {
      return mid;
    }

    if (arr[mid] < target) {
      left = mid + 1;
    } else {
      right = mid - 1;
    }
  }

  return -1;
}
```

## Time Complexity

The algorithm has O(log n) time complexity because it eliminates half of the remaining elements in each iteration.

## Usage Example

```javascript
const numbers = [1, 3, 5, 7, 9, 11, 13];
const index = binarySearch(numbers, 7);
console.log(`Found at index: ${index}`);
```

This would output "Found at index: 3" since 7 is at position 3 in the array.